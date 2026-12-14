/**
 * Nhắc hạn nộp trước 24 giờ và 1 giờ (thiết kế 8.13, ASSIGNMENT-024), mỗi 5 phút.
 * Hạn là hạn hiệu lực của từng học viên: yêu cầu nộp lại đang mở → hạn riêng →
 * hạn chung. Khóa trùng là (đối tượng, mốc, hạn): đổi hạn thì nhắc theo hạn mới,
 * chạy lại không nhắc hai lần.
 */
import { systemTransaction } from "@qllh/database";
import { effectiveDue } from "@qllh/domain";
import {
  reminderRange,
  REMINDER_WINDOW_MINUTES,
} from "../../m03/worker/reminders";
import {
  dbNow,
  lockAssignment,
  m05SystemWorkspaceTransaction,
} from "../shared/context";
import { readM05Flag } from "../shared/settings";
import { lockActiveWorkspace, workerErrorCode } from "./common";
import { notifyM05 } from "./notify";

const MINUTE_MS = 60_000;
const PAGE_SIZE = 100;
const MARKS = [
  { kind: "assignment_due_24h", minutes: 24 * 60 },
  { kind: "assignment_due_1h", minutes: 60 },
] as const;
type MarkKind = (typeof MARKS)[number]["kind"];
type Candidate = { id: string; workspaceId: string };

/** Một hàng cho mỗi bài dù nhiều hạn rơi vào các mốc nhắc. */
function candidatePage(requestId: string, now: Date, afterId?: string) {
  return systemTransaction(requestId, (tx) =>
    tx.assignment.findMany({
      where: {
        status: "PUBLISHED",
        trashedAt: null,
        id: { gt: afterId },
        OR: MARKS.flatMap(({ minutes }) => {
          const due = reminderRange(now, minutes);
          return [
            { dueAt: due },
            { targets: { some: { revokedAt: null, individualDueAt: due } } },
            {
              targets: {
                some: {
                  revokedAt: null,
                  resubmits: { some: { status: "OPEN" as const, dueAt: due } },
                },
              },
            },
          ];
        }),
      },
      select: { id: true, workspaceId: true },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
    }),
  );
}

async function remindAssignment(
  requestId: string,
  { id, workspaceId }: Candidate,
) {
  return m05SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const sent: Record<MarkKind, number> = {
      assignment_due_24h: 0,
      assignment_due_1h: 0,
    };
    const workspace = await lockActiveWorkspace(tx, workspaceId);
    if (!workspace) return sent;
    // Workspace → lớp → bài. Khóa bài UPDATE chặn nộp bài, đổi hạn riêng và
    // yêu cầu nộp lại (lấy SHARE trên bài). Coordinator đổi roster khóa workspace.
    const assignment = await lockAssignment({ tx, workspaceId }, id);
    if (
      assignment.status !== "PUBLISHED" ||
      assignment.classroom.status !== "ACTIVE"
    )
      return sent;

    const now = await dbNow(tx);
    // Sự kiện chung cho mở khóa thủ công và hết hạn khóa tự động.
    const unlock = await tx.outboxEvent.findFirst({
      where: {
        type: "identity.account.unlocked",
        occurredAt: {
          gt: new Date(now.getTime() - REMINDER_WINDOW_MINUTES * MINUTE_MS),
        },
        payload: { path: ["userId"], equals: workspace.ownerId },
      },
      select: { occurredAt: true },
      orderBy: { occurredAt: "desc" },
    });
    const targets = await tx.assignmentTarget.findMany({
      where: {
        workspaceId,
        assignmentId: id,
        revokedAt: null,
        membership: { status: "ACTIVE" },
      },
      select: {
        id: true,
        individualDueAt: true,
        submission: { select: { currentAttemptId: true } },
        resubmits: { where: { status: "OPEN" }, select: { dueAt: true } },
        membership: {
          select: {
            student: {
              select: { user: { select: { id: true, status: true } } },
            },
          },
        },
      },
    });
    for (const mark of MARKS) {
      const range = reminderRange(now, mark.minutes);
      const recipients = targets.flatMap((target) => {
        const user = target.membership.student.user;
        const resubmit = target.resubmits[0] ?? null;
        const submitted = !resubmit && target.submission?.currentAttemptId;
        const due = effectiveDue(target, assignment, resubmit);
        if (user?.status !== "ACTIVE" || submitted || !due) return [];
        if (due <= range.gt || due > range.lte) return [];
        if (
          unlock &&
          due.getTime() - mark.minutes * MINUTE_MS < unlock.occurredAt.getTime()
        )
          return [];
        return [
          {
            userId: user.id,
            eventId: `m05-reminder:${target.id}:${due.getTime()}`,
          },
        ];
      });
      sent[mark.kind] = await notifyM05(tx, {
        workspaceId,
        kind: mark.kind,
        targetType: "Assignment",
        targetId: assignment.id,
        params: { classId: assignment.classId, code: assignment.code },
        recipients,
      });
    }
    return sent;
  });
}

type Failure = { assignmentId: string; errorCode: string };

/** Job mỗi 5 phút, dùng cửa sổ 10 phút của reminderRange để còn một lượt gửi bù. */
export async function runM05ReminderSweep(
  requestId: string,
  onFailure?: (failure: Failure) => void,
) {
  const summary = { assignments: 0, failed: 0, due24h: 0, due1h: 0 };
  const now = await systemTransaction(requestId, async (tx) =>
    (await readM05Flag(tx, "assignment.reminders_enabled")) ? dbNow(tx) : null,
  );
  if (!now) return summary;
  let afterId: string | undefined;
  for (;;) {
    const page = await candidatePage(requestId, now, afterId);
    for (const candidate of page) {
      try {
        const sent = await remindAssignment(requestId, candidate);
        summary.assignments += 1;
        summary.due24h += sent.assignment_due_24h;
        summary.due1h += sent.assignment_due_1h;
      } catch (error) {
        summary.failed += 1;
        onFailure?.({
          assignmentId: candidate.id,
          errorCode: workerErrorCode(error),
        });
      }
    }
    if (page.length < PAGE_SIZE) break;
    afterId = page.at(-1)!.id;
  }
  if (summary.failed && !summary.assignments)
    throw new Error("M05_REMINDERS_ALL_FAILED");
  return summary;
}
