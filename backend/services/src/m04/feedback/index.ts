/**
 * Nhận xét theo buổi (ADR 0013; thiết kế m04-nhan-xet-chuong-trinh-thiet-ke.md
 * mục 3). Giáo viên đọc/ghi qua `teacherTransaction` (RLS theo workspace);
 * học viên chỉ đọc bản đã gửi qua `member_lesson_feedback()`.
 *
 * Luồng chuẩn: điểm danh không nằm ở đây — tab Nhận xét đổi điểm danh bằng
 * đúng bộ xử lý của tab Điểm danh (M03). Gửi nhận xét cần buổi đã lưu điểm
 * danh (`FEEDBACK_ATTENDANCE_REQUIRED`).
 */
import type { Prisma } from "@qllh/database";
import {
  classAllows,
  lessonOpenForRecords,
  DomainError,
  feedbackDraftSchema,
  feedbackRatings,
  feedbackSendSchema,
  feedbackSendable,
  feedbackState,
  type FeedbackRating,
  type FeedbackState,
} from "@qllh/domain";
import { z } from "zod";
import { createId, writeAudit, writeOutbox } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  loadMembershipChanges,
  rosterEligibility,
} from "../../m03/shared/eligibility";
import { registerLessonHook } from "../../m03/shared/lesson-hooks";
import {
  dbNow,
  m04Error,
  M04_EVENTS,
  studentReadTransaction,
  teacherTransaction,
} from "../shared";
import { emailPolicy } from "../../email/policy";
import { lessonPlanBrief } from "../lesson-plan";
import { awaitingFeedbackLessons } from "./awaiting";

export * from "./awaiting";

type Tx = Prisma.TransactionClient;
const idSchema = z.string().min(1).max(40);
/** Số nhận xét đã gửi gần nhất hiển thị cạnh khung nhận xét. */
const RECENT_COUNT = 3;

async function lessonFor(tx: Tx, workspaceId: string, lessonId: string) {
  const lesson = await tx.lesson.findFirst({
    where: { id: idSchema.parse(lessonId), workspaceId },
    select: {
      id: true,
      code: true,
      title: true,
      classId: true,
      startsAt: true,
      endsAt: true,
      timezone: true,
      status: true,
      attendanceVersion: true,
      classroom: { select: { name: true, code: true, status: true } },
    },
  });
  if (!lesson) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
  return lesson;
}
type LessonFacts = Awaited<ReturnType<typeof lessonFor>>;

/**
 * Cùng điều kiện "buổi đang mở" của điểm danh M03 (Q04) — quy tắc chung ở
 * `@qllh/domain` (`class-access-rules.ts`).
 */
function lessonOpen(lesson: LessonFacts, now: Date) {
  return (
    lessonOpenForRecords(lesson, now) &&
    classAllows("feedback", lesson.classroom.status)
  );
}

/** Học viên của lớp kèm điều kiện roster — dùng đúng quy tắc M03 (mục 8.6). */
async function feedbackRoster(
  tx: Tx,
  workspaceId: string,
  lesson: LessonFacts,
) {
  const memberships = await tx.membership.findMany({
    where: { workspaceId, classId: lesson.classId },
    select: {
      id: true,
      studentId: true,
      student: {
        select: {
          code: true,
          user: { select: { name: true, email: true, status: true } },
        },
      },
    },
    orderBy: { joinedAt: "asc" },
  });
  const [changes, saved] = await Promise.all([
    loadMembershipChanges(
      tx,
      memberships.map((m) => m.id),
    ),
    tx.attendanceRoster.findMany({
      where: { workspaceId, lessonId: lesson.id },
      select: { membershipId: true, eligible: true, exceptionReason: true },
    }),
  ]);
  const prior = new Map(saved.map((row) => [row.membershipId, row]));
  return memberships.map((m) => {
    const row = prior.get(m.id);
    const eligible = row
      ? row.eligible || Boolean(row.exceptionReason)
      : rosterEligibility(changes.get(m.id) ?? [], lesson.startsAt).eligible;
    return {
      membershipId: m.id,
      studentId: m.studentId,
      studentCode: m.student.code,
      studentName: m.student.user?.name ?? m.student.code,
      /** Học viên có tài khoản đang hoạt động — nhận được thông báo/email. */
      reachable: m.student.user?.status === "ACTIVE",
      eligible,
    };
  });
}

type FeedbackRow = Awaited<
  ReturnType<Tx["lessonFeedback"]["findMany"]>
>[number];

function contentOf(row: FeedbackRow | undefined) {
  return {
    rating: (row?.rating ?? null) as FeedbackRating | null,
    tags: row?.tags ?? [],
    customTags: row?.customTags ?? [],
    message: row?.message ?? "",
  };
}

function sentOf(row: FeedbackRow | undefined) {
  if (!row?.sentAt) return null;
  return {
    rating: row.sentRating as FeedbackRating | null,
    tags: row.sentTags,
    customTags: row.sentCustomTags,
    message: row.sentMessage ?? "",
    sentAt: row.sentAt,
    sendCount: row.sendCount,
  };
}

function stateOf(row: FeedbackRow | undefined): FeedbackState {
  return feedbackState(contentOf(row), sentOf(row));
}

// ---------------------------------------------------------------------------
// Giáo viên: đọc
// ---------------------------------------------------------------------------

/** Khung Nhận xét của một buổi: học viên đủ điều kiện, nháp, bản đã gửi, thống kê. */
export async function getLessonFeedbackBoard(
  actor: M02Actor,
  lessonId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      const now = await dbNow(tx);
      const roster = (await feedbackRoster(tx, workspaceId, lesson)).filter(
        (row) => row.eligible,
      );
      const ids = roster.map((row) => row.membershipId);
      const [rows, recent, plan] = await Promise.all([
        tx.lessonFeedback.findMany({
          where: { workspaceId, lessonId: lesson.id },
        }),
        tx.lessonFeedback.findMany({
          where: {
            workspaceId,
            membershipId: { in: ids },
            lessonId: { not: lesson.id },
            sentAt: { not: null },
            hiddenAt: null,
            lesson: { startsAt: { lt: lesson.startsAt } },
          },
          select: {
            membershipId: true,
            lessonId: true,
            sentRating: true,
            sentTags: true,
            sentCustomTags: true,
            sentMessage: true,
            sentAt: true,
            lesson: { select: { code: true, startsAt: true } },
          },
          orderBy: { lesson: { startsAt: "desc" } },
        }),
        // Thẻ "Giáo án": đọc từ LessonPlan (Q07); soạn ở tab Chương trình.
        lessonPlanBrief(tx, workspaceId, lesson.id),
      ]);
      const byMember = new Map(rows.map((row) => [row.membershipId, row]));
      const recentBy = new Map<string, typeof recent>();
      for (const row of recent) {
        const list = recentBy.get(row.membershipId) ?? [];
        if (list.length < RECENT_COUNT) list.push(row);
        recentBy.set(row.membershipId, list);
      }
      const distribution = Object.fromEntries(
        feedbackRatings.map((rating) => [rating, 0]),
      ) as Record<FeedbackRating, number>;
      let rated = 0;
      let sent = 0;
      let sendable = 0;
      const students = roster.map((student) => {
        const row = byMember.get(student.membershipId);
        const state = stateOf(row);
        const content = contentOf(row);
        if (content.rating) {
          rated += 1;
          distribution[content.rating] += 1;
        }
        if (row?.sentAt) sent += 1;
        if (feedbackSendable(state, content.rating)) sendable += 1;
        return {
          ...student,
          feedback: {
            id: row?.id ?? null,
            version: row?.version ?? 0,
            state,
            ...content,
            sent: sentOf(row),
          },
          recent: (recentBy.get(student.membershipId) ?? []).map((item) => ({
            lessonId: item.lessonId,
            lessonCode: item.lesson.code,
            startsAt: item.lesson.startsAt,
            rating: item.sentRating,
            tags: item.sentTags,
            customTags: item.sentCustomTags,
            message: item.sentMessage ?? "",
            sentAt: item.sentAt,
          })),
        };
      });
      return {
        lesson: {
          id: lesson.id,
          code: lesson.code,
          title: lesson.title,
          plan,
          classId: lesson.classId,
          className: lesson.classroom.name,
          startsAt: lesson.startsAt,
          endsAt: lesson.endsAt,
          timezone: lesson.timezone,
          status: lesson.status,
          attendanceVersion: lesson.attendanceVersion,
          open: lessonOpen(lesson, now),
        },
        students,
        stats: {
          eligible: students.length,
          rated,
          sent,
          sendable,
          distribution,
        },
        /** Q05: email nhận xét chỉ gửi khi `EMAIL_POLICY=all`. */
        emailEnabled: emailPolicy() === "all",
      };
    },
  );
}

/** Tóm tắt nhận xét theo buổi của một lớp (chấm trạng thái ở bộ chọn buổi). */
export async function getClassFeedbackSummary(
  actor: M02Actor,
  classId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const klass = await tx.classroom.findFirst({
        where: { id: idSchema.parse(classId), workspaceId },
        select: { id: true },
      });
      if (!klass) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
      const rows = await tx.lessonFeedback.findMany({
        where: { workspaceId, lesson: { classId } },
      });
      const lessons = new Map<
        string,
        { lessonId: string; rated: number; sent: number; sendable: number }
      >();
      for (const row of rows) {
        const entry = lessons.get(row.lessonId) ?? {
          lessonId: row.lessonId,
          rated: 0,
          sent: 0,
          sendable: 0,
        };
        const state = stateOf(row);
        if (row.rating) entry.rated += 1;
        if (row.sentAt) entry.sent += 1;
        if (feedbackSendable(state, row.rating)) entry.sendable += 1;
        lessons.set(row.lessonId, entry);
      }
      return { lessons: [...lessons.values()] };
    },
  );
}

/** Trang "Cần nhận xét": buổi chờ nhận xét qua mọi lớp (cùng định nghĩa với trang chủ). */
export async function listFeedbackInbox(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const awaiting = await awaitingFeedbackLessons(tx, workspaceId, now);
      if (!awaiting.length) return { now, items: [] };
      const lessons = await tx.lesson.findMany({
        where: {
          workspaceId,
          id: { in: awaiting.map((row) => row.lessonId) },
        },
        select: {
          id: true,
          code: true,
          title: true,
          startsAt: true,
          endsAt: true,
          timezone: true,
          classId: true,
          classroom: { select: { name: true, code: true } },
        },
      });
      const byId = new Map(lessons.map((row) => [row.id, row]));
      return {
        now,
        items: awaiting.flatMap((row) => {
          const lesson = byId.get(row.lessonId);
          return lesson
            ? [
                {
                  lessonId: lesson.id,
                  lessonCode: lesson.code,
                  lessonTitle: lesson.title,
                  startsAt: lesson.startsAt,
                  endsAt: lesson.endsAt,
                  timezone: lesson.timezone,
                  classId: lesson.classId,
                  className: lesson.classroom.name,
                  classCode: lesson.classroom.code,
                  missing: row.missing,
                },
              ]
            : [];
        }),
      };
    },
  );
}

// ---------------------------------------------------------------------------
// Giáo viên: ghi
// ---------------------------------------------------------------------------

async function openLessonForWrite(
  tx: Tx,
  workspaceId: string,
  lessonId: string,
) {
  await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${lessonId} AND "workspaceId" = ${workspaceId} FOR SHARE`;
  const lesson = await lessonFor(tx, workspaceId, lessonId);
  if (!lessonOpen(lesson, await dbNow(tx)))
    throw m04Error("FEEDBACK_LESSON_NOT_OPEN");
  return lesson;
}

/** Tự lưu bản nháp của một học viên (`expectedVersion`, 0 khi chưa có). */
export async function saveFeedbackDraft(
  actor: M02Actor,
  lessonId: string,
  membershipId: string,
  raw: unknown,
) {
  const parsed = feedbackDraftSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("FEEDBACK_INVALID", { issues: parsed.error.issues });
  const input = parsed.data;
  idSchema.parse(membershipId);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await openLessonForWrite(tx, workspaceId, lessonId);
      const roster = await feedbackRoster(tx, workspaceId, lesson);
      if (
        !roster.some((row) => row.membershipId === membershipId && row.eligible)
      )
        throw m04Error("FEEDBACK_NOT_ELIGIBLE");
      const data = {
        rating: input.rating,
        tags: input.tags,
        customTags: input.customTags.map((tag) => tag.trim()),
        message: input.message,
      };
      const existing = await tx.lessonFeedback.findFirst({
        where: { workspaceId, lessonId: lesson.id, membershipId },
      });
      let row: FeedbackRow;
      if (!existing) {
        if (input.expectedVersion !== 0)
          throw m04Error("FEEDBACK_STALE", { current: 0 }, 409);
        try {
          row = await tx.lessonFeedback.create({
            data: {
              workspaceId,
              lessonId: lesson.id,
              membershipId,
              createdById: actor.id,
              version: 1,
              ...data,
            },
          });
        } catch {
          throw m04Error("FEEDBACK_STALE", undefined, 409);
        }
      } else {
        const updated = await tx.lessonFeedback.updateMany({
          where: { id: existing.id, version: input.expectedVersion },
          data: { ...data, version: { increment: 1 } },
        });
        if (!updated.count)
          throw m04Error("FEEDBACK_STALE", { current: existing.version }, 409);
        row = await tx.lessonFeedback.findUniqueOrThrow({
          where: { id: existing.id },
        });
      }
      return { id: row.id, version: row.version, state: stateOf(row) };
    },
  );
}

/**
 * Gửi nhận xét: chép bản nháp sang cột `sent*`, đúng phiên bản giáo viên đã
 * xác nhận. Một bản đã đổi ở nơi khác thì cả lô dừng với
 * `FEEDBACK_PREVIEW_CHANGED` (D13). Bản chưa có mức báo `FEEDBACK_EMPTY`, bản
 * trùng bản đã gửi được bỏ qua.
 */
export async function sendFeedback(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const input = feedbackSendSchema.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await openLessonForWrite(tx, workspaceId, lessonId);
      if (lesson.attendanceVersion === 0)
        throw m04Error("FEEDBACK_ATTENDANCE_REQUIRED");
      const roster = await feedbackRoster(tx, workspaceId, lesson);
      const eligible = new Set(
        roster.filter((row) => row.eligible).map((row) => row.membershipId),
      );
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "LessonFeedback"
        WHERE "workspaceId" = ${workspaceId} AND "lessonId" = ${lesson.id}
        FOR UPDATE`;
      const all = rows.length
        ? await tx.lessonFeedback.findMany({
            where: { id: { in: rows.map((row) => row.id) } },
          })
        : [];
      const byMember = new Map(all.map((row) => [row.membershipId, row]));
      const changed = input.items
        .filter(
          (item) =>
            !eligible.has(item.membershipId) ||
            (byMember.get(item.membershipId)?.version ?? 0) !==
              item.expectedVersion,
        )
        .map((item) => item.membershipId);
      if (changed.length)
        throw m04Error("FEEDBACK_PREVIEW_CHANGED", { membershipIds: changed });
      const targets: FeedbackRow[] = [];
      for (const { membershipId } of input.items) {
        const row = byMember.get(membershipId);
        if (!row?.rating) throw m04Error("FEEDBACK_EMPTY", { membershipId });
        if (feedbackSendable(stateOf(row), row.rating)) targets.push(row);
      }
      if (!targets.length) return { sent: 0, updated: 0 };
      const now = await dbNow(tx);
      const first: string[] = [];
      const again: string[] = [];
      for (const row of targets) {
        await tx.lessonFeedback.update({
          where: { id: row.id },
          data: {
            sentRating: row.rating,
            sentTags: row.tags,
            sentCustomTags: row.customTags,
            sentMessage: row.message,
            sentAt: now,
            sentById: actor.id,
            sendCount: { increment: 1 },
            version: { increment: 1 },
          },
        });
        (row.sentAt ? again : first).push(row.id);
      }
      const actionId = createId();
      for (const [type, ids] of [
        [M04_EVENTS.feedbackSent, first],
        [M04_EVENTS.feedbackUpdated, again],
      ] as const) {
        if (!ids.length) continue;
        await writeOutbox(tx, {
          type,
          dedupeKey: `${type}:${lesson.id}:${actionId}`,
          payload: {
            workspaceId,
            lessonId: lesson.id,
            classId: lesson.classId,
            feedbackIds: ids,
            actionId,
          },
        });
        await writeAudit(tx, {
          actorId: actor.id,
          action: type,
          targetType: "Lesson",
          targetId: lesson.id,
          workspaceId,
          after: { count: ids.length },
          requestId: actor.requestId,
        });
      }
      return { sent: first.length, updated: again.length };
    },
  );
}

// ---------------------------------------------------------------------------
// Học viên: chỉ bản đã gửi của chính mình (Q01)
// ---------------------------------------------------------------------------

export type MemberFeedbackRow = {
  lessonId: string;
  lessonCode: string;
  lessonTitle: string | null;
  startsAt: Date;
  rating: FeedbackRating;
  tags: string[];
  customTags: string[];
  message: string;
  sentAt: Date;
  sendCount: number;
};

export async function getMyLessonFeedback(
  actor: M02Actor,
  membershipId: string,
) {
  const id = idSchema.parse(membershipId);
  return studentReadTransaction(actor, async (tx) => {
    const items = await tx.$queryRaw<MemberFeedbackRow[]>`
      SELECT * FROM member_lesson_feedback(${id})`;
    return { items };
  });
}

// ---------------------------------------------------------------------------
// Buổi bị hủy → ẩn với học viên; khôi phục → hiện lại (thiết kế 3.2)
// ---------------------------------------------------------------------------

registerLessonHook({
  key: "m04.feedback",
  async onChange(ctx, change) {
    if (change.kind !== "cancelled" && change.kind !== "restored") return;
    const hide = change.kind === "cancelled";
    const result = await ctx.tx.lessonFeedback.updateMany({
      where: {
        workspaceId: ctx.workspaceId,
        lessonId: { in: [...change.lessonIds] },
        hiddenAt: hide ? null : { not: null },
      },
      data: { hiddenAt: hide ? ctx.now : null, version: { increment: 1 } },
    });
    if (result.count)
      await writeAudit(ctx.tx, {
        actorId: ctx.actorId ?? undefined,
        action: M04_EVENTS.feedbackHidden,
        targetType: "Lesson",
        targetId: change.lessonIds.join(","),
        workspaceId: ctx.workspaceId,
        after: { hidden: hide, count: result.count },
        requestId: ctx.requestId,
      });
  },
});
