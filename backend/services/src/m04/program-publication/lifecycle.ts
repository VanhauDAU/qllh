/**
 * Lịch chờ theo vòng đời buổi và lớp (bảng 10.2). Chạy TRONG transaction của
 * lệnh M02/M03, sau khi các hàng đã khóa. Bản đang công bố không bao giờ bị đổi
 * ở đây: buổi hủy tự ẩn vì hàm đọc của học viên lọc theo trạng thái buổi.
 * Khóa workspace do trigger DB xử lý (migration 202612240002).
 */
import { M04_EVENTS, programReleaseDueAt } from "@qllh/domain";
import { registerCompletionEffect } from "../../m02/shared";
import {
  registerLessonHook,
  type LessonHookContext,
} from "../../m03/shared/lesson-hooks";
import {
  auditProgram,
  cancelPendingReleases,
  releaseAudit,
  releaseInclude,
  updatePublication,
} from "./store";

/** Cập nhật mốc của các lịch chờ theo trạng thái buổi vừa ghi. */
async function recomputeDue(
  ctx: LessonHookContext,
  lessonIds: readonly string[],
  modes: ("BEFORE_START" | "AT_START" | "ON_COMPLETION")[],
) {
  const rows = await ctx.tx.lessonPlanRelease.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      lessonId: { in: [...lessonIds] },
      status: "PENDING",
      mode: { in: modes },
    },
    include: {
      ...releaseInclude,
      lesson: { select: { startsAt: true, status: true, completedAt: true } },
    },
    orderBy: { lessonId: "asc" },
  });
  for (const row of rows) {
    const dueAt = programReleaseDueAt(row, row.lesson);
    if (dueAt?.getTime() === row.dueAt?.getTime()) continue;
    await ctx.tx.lessonPlanRelease.update({
      where: { id: row.id },
      // Mốc mới là một lần hẹn mới: bỏ thời gian chờ của lần thử cũ.
      data: { dueAt, nextAttemptAt: ctx.now, attemptCount: 0 },
    });
    const publication = await updatePublication(ctx.tx, {
      workspaceId: ctx.workspaceId,
      lessonId: row.lessonId,
      actorId: ctx.actorId,
    });
    await auditProgram(ctx.tx, {
      actor: { id: ctx.actorId, requestId: ctx.requestId },
      workspaceId: ctx.workspaceId,
      lessonId: row.lessonId,
      event: M04_EVENTS.programRescheduled,
      after: {
        ...releaseAudit({ ...row, dueAt }),
        reasonCode: "LESSON_CHANGED",
        publicationVersion: publication.version,
      },
    });
  }
}

registerLessonHook({
  key: "m04.program-releases",
  async onChange(ctx, change) {
    switch (change.kind) {
      case "rescheduled":
        return recomputeDue(ctx, change.lessonIds, [
          "BEFORE_START",
          "AT_START",
        ]);
      case "completed":
      case "reopened":
        return recomputeDue(ctx, change.lessonIds, ["ON_COMPLETION"]);
      case "cancelled":
        await cancelPendingReleases(ctx.tx, {
          actor: { id: ctx.actorId, requestId: ctx.requestId },
          workspaceId: ctx.workspaceId,
          where: { lessonId: { in: [...change.lessonIds] } },
          reasonCode: "LESSON_CANCELLED",
          now: ctx.now,
        });
        return;
      // Công bố lịch không tự công bố nội dung (D02); khôi phục buổi không hồi
      // sinh lịch đã hủy (D13).
      case "published":
      case "restored":
        return;
    }
  },
  /**
   * Xem trước đổi lịch (mục 5.2): số lịch công bố sẽ đến hạn ngay sau khi áp
   * giờ mới, để giáo viên hủy hẹn trước nếu không muốn.
   */
  async previewReschedule({ tx, workspaceId, now, changes }) {
    const startsBy = new Map(
      changes.map((row) => [row.lessonId, row.startsAt]),
    );
    const rows = await tx.lessonPlanRelease.findMany({
      where: {
        workspaceId,
        lessonId: { in: [...startsBy.keys()] },
        status: "PENDING",
        mode: { in: ["BEFORE_START", "AT_START"] },
        dueAt: { gt: now },
      },
      select: { lessonId: true, mode: true, offsetMinutes: true },
    });
    const due = rows.filter((row) => {
      const dueAt = programReleaseDueAt(row, {
        startsAt: startsBy.get(row.lessonId)!,
        status: "SCHEDULED",
      });
      return dueAt !== null && dueAt.getTime() <= now.getTime();
    });
    return { programReleasesDueNow: due.length };
  },
});

registerCompletionEffect({
  key: "m04.program-releases",
  async onComplete(ctx) {
    await cancelPendingReleases(ctx.tx, {
      actor: { id: ctx.actorId, requestId: ctx.requestId },
      workspaceId: ctx.workspaceId,
      where: { lesson: { classId: ctx.classId } },
      reasonCode: "CLASS_NOT_ACTIVE",
      now: ctx.now,
    });
  },
  async preview({ tx, workspaceId, classId }) {
    return {
      programReleasesToCancel: await tx.lessonPlanRelease.count({
        where: { workspaceId, status: "PENDING", lesson: { classId } },
      }),
    };
  },
});
