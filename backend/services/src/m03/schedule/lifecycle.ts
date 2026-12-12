/**
 * Hiệu ứng kết thúc lớp `m03.schedule` (thiết kế M03 mục 8.13, M03-D12;
 * SCHEDULE-052). Chạy TRONG transaction hoàn thành lớp của M02 (đã khóa lớp).
 * Mở lại lớp KHÔNG khôi phục buổi đã hủy.
 */
import { registerCompletionEffect } from "../../m02/shared";
import { signalClassChanged } from "../../m04/shared/live-sync";
import { M03_EVENTS, runLessonHooks } from "../shared";
import { draftDependents } from "./lessons";
import { writeAudit, writeOutbox } from "../../m01/shared";

export const CLASS_COMPLETED_REASON = "CLASS_COMPLETED";

registerCompletionEffect({
  key: "m03.schedule",
  // Thiết kế M03 mục 8.13: completion-preview cảnh báo số buổi tương lai bị
  // hủy và số buổi đã qua chưa điểm danh/chưa hoàn thành — không chặn.
  async preview({ tx, workspaceId, classId, now }) {
    const [futureScheduled, futureDrafts, pastUnrecorded, pastUncompleted] =
      await Promise.all([
        tx.lesson.count({
          where: {
            workspaceId,
            classId,
            startsAt: { gt: now },
            status: "SCHEDULED",
          },
        }),
        tx.lesson.findMany({
          where: {
            workspaceId,
            classId,
            startsAt: { gt: now },
            status: "DRAFT",
          },
          select: { id: true },
        }),
        tx.lesson.count({
          where: {
            workspaceId,
            classId,
            startsAt: { lte: now },
            status: { in: ["SCHEDULED", "COMPLETED"] },
            attendanceVersion: 0,
          },
        }),
        tx.lesson.count({
          where: {
            workspaceId,
            classId,
            endsAt: { lte: now },
            status: "SCHEDULED",
          },
        }),
      ]);
    // Nháp có dữ liệu liên quan thì giữ lại (giống onComplete).
    const kept = await draftDependents(
      tx,
      workspaceId,
      futureDrafts.map((row) => row.id),
    );
    return {
      lessonsToCancel: futureScheduled,
      draftsToRemove: futureDrafts.length - kept.size,
      lessonsWithoutAttendance: pastUnrecorded,
      lessonsNotCompleted: pastUncompleted,
    };
  },
  async onComplete({ tx, workspaceId, classId, now, actorId, requestId }) {
    const future = await tx.lesson.findMany({
      where: {
        workspaceId,
        classId,
        startsAt: { gt: now },
        status: { in: ["DRAFT", "SCHEDULED"] },
      },
      select: { id: true, status: true },
    });
    const drafts = future.filter((row) => row.status === "DRAFT");
    const scheduled = future.filter((row) => row.status === "SCHEDULED");
    // Nháp không phụ thuộc: xóa (revision xóa theo FK cascade).
    const kept = await draftDependents(
      tx,
      workspaceId,
      drafts.map((row) => row.id),
    );
    const removable = drafts.map((row) => row.id).filter((id) => !kept.has(id));
    await tx.lessonDocument.deleteMany({
      where: {
        workspaceId,
        lessonId: { in: removable },
        removedAt: { not: null },
      },
    });
    await tx.lesson.deleteMany({ where: { id: { in: removable } } });
    for (const row of scheduled) {
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: CLASS_COMPLETED_REASON,
          version: { increment: 1 },
        },
      });
      await tx.lessonRevision.create({
        data: {
          workspaceId,
          lessonId: row.id,
          version: updated.version,
          kind: "CANCELLED",
          scope: "BULK",
          reason: CLASS_COMPLETED_REASON,
          actorId,
        },
      });
    }
    await tx.recurrence.updateMany({
      where: { workspaceId, classId, status: "ACTIVE" },
      data: { status: "ENDED", version: { increment: 1 } },
    });
    if (future.length > 0)
      await signalClassChanged(
        tx,
        "schedule_changed",
        workspaceId,
        classId,
        actorId,
      );
    if (scheduled.length > 0) {
      const lessonIds = scheduled.map((row) => row.id);
      await writeAudit(tx, {
        actorId,
        action: M03_EVENTS.lessonCancelled,
        targetType: "Classroom",
        targetId: classId,
        workspaceId,
        after: { classId, lessonIds, reason: CLASS_COMPLETED_REASON },
        requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.lessonCancelled,
        dedupeKey: `${M03_EVENTS.lessonCancelled}:class-completed:${classId}:${now.getTime()}`,
        payload: {
          workspaceId,
          classId,
          lessonIds,
          reason: CLASS_COMPLETED_REASON,
        },
      });
      await runLessonHooks(
        { tx, workspaceId, now, actorId, requestId },
        { kind: "cancelled", lessonIds },
      );
    }
  },
});
