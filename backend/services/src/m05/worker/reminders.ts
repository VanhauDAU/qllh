/**
 * Nhắc hạn nộp trước 24 giờ và 1 giờ (thiết kế 8.13, ASSIGNMENT-024), mỗi 5 phút.
 * Hạn là hạn hiệu lực của từng học viên: yêu cầu nộp lại đang mở → hạn riêng →
 * hạn chung. Khóa trùng là (đối tượng, mốc, hạn): đổi hạn thì nhắc theo hạn mới,
 * chạy lại không nhắc hai lần.
 */
import { systemTransaction } from "@qllh/database";
import { effectiveDue } from "@qllh/domain";
import { reminderRange } from "../../m03/worker/reminders";
import {
  dbNow,
  m05SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";
import { readM05Flag } from "../shared/settings";
import { notifyM05 } from "./notify";

const MARKS = [
  { kind: "assignment_due_24h", minutes: 24 * 60 },
  { kind: "assignment_due_1h", minutes: 60 },
] as const;
type MarkKind = (typeof MARKS)[number]["kind"];

/** Bài có ít nhất một hạn rơi vào mốc nhắc; điều kiện chi tiết kiểm lại sau. */
async function candidates(requestId: string) {
  return systemTransaction(requestId, async (tx) => {
    if (!(await readM05Flag(tx, "assignment.reminders_enabled"))) return [];
    const now = await dbNow(tx);
    const found = new Map<string, string>();
    for (const mark of MARKS) {
      const due = reminderRange(now, mark.minutes);
      const classDue = await tx.assignment.findMany({
        where: { status: "PUBLISHED", dueAt: due },
        select: { id: true, workspaceId: true },
      });
      const ownDue = await tx.assignmentTarget.findMany({
        where: { individualDueAt: due, revokedAt: null },
        select: { assignmentId: true, workspaceId: true },
      });
      const resubmits = await tx.resubmitRequest.findMany({
        where: { status: "OPEN", dueAt: due },
        select: {
          workspaceId: true,
          target: { select: { assignmentId: true } },
        },
      });
      for (const row of classDue) found.set(row.id, row.workspaceId);
      for (const row of ownDue) found.set(row.assignmentId, row.workspaceId);
      for (const row of resubmits)
        found.set(row.target.assignmentId, row.workspaceId);
    }
    return [...found].map(([id, workspaceId]) => ({ id, workspaceId }));
  });
}

async function remindAssignment(
  requestId: string,
  candidate: { id: string; workspaceId: string },
) {
  const { id, workspaceId } = candidate;
  return m05SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const sent: Record<MarkKind, number> = {
      assignment_due_24h: 0,
      assignment_due_1h: 0,
    };
    if (!(await workspaceIsActive(tx, workspaceId))) return sent;
    const assignment = await tx.assignment.findFirst({
      where: {
        id,
        workspaceId,
        status: "PUBLISHED",
        classroom: { status: "ACTIVE" },
      },
      select: { id: true, classId: true, code: true, dueAt: true },
    });
    if (!assignment) return sent;
    const now = await dbNow(tx);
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

/** Job mỗi 5 phút. Trả số nhắc vừa gửi theo mốc (không có dữ liệu cá nhân). */
export async function runM05ReminderSweep(requestId: string) {
  const summary = { assignments: 0, due24h: 0, due1h: 0 };
  for (const candidate of await candidates(requestId)) {
    const sent = await remindAssignment(requestId, candidate);
    summary.assignments += 1;
    summary.due24h += sent.assignment_due_24h;
    summary.due1h += sent.assignment_due_1h;
  }
  return summary;
}
