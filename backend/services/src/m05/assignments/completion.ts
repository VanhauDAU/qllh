/**
 * Hiệu ứng kết thúc lớp `m05.assignments` (thiết kế 8.14). Chạy trong
 * transaction của M02, lớp đã khóa FOR UPDATE nên không đua với công bố, mở lại
 * hay hẹn giờ. Mở lại lớp KHÔNG tự mở lại bài: giáo viên mở từng bài.
 */
import { M05_EVENTS } from "@qllh/domain";
import { registerCompletionEffect } from "../../m02/shared/completion";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import { classCounts } from "./queries";

registerCompletionEffect({
  key: "m05.assignments",
  async preview({ tx, workspaceId, classId }) {
    const [open, scheduled, counts] = await Promise.all([
      tx.assignment.count({
        where: { workspaceId, classId, status: "PUBLISHED" },
      }),
      tx.assignment.count({
        where: {
          workspaceId,
          classId,
          status: "DRAFT",
          scheduledPublishAt: { not: null },
        },
      }),
      classCounts(tx, workspaceId, classId),
    ]);
    return {
      assignmentsToClose: open,
      assignmentSchedulesToCancel: scheduled,
      submissionsUngraded: counts.ungraded,
      gradesNotReturned: counts.gradeDrafts,
    };
  },
  async onComplete({ tx, workspaceId, classId, now, actorId, requestId }) {
    const rows = await tx.assignment.findMany({
      where: {
        workspaceId,
        classId,
        OR: [
          { status: "PUBLISHED" },
          { status: "DRAFT", scheduledPublishAt: { not: null } },
        ],
      },
      select: { id: true, status: true, scheduledPublishAt: true },
      orderBy: { id: "asc" },
    });
    for (const row of rows) {
      const open = row.status === "PUBLISHED";
      await tx.assignment.update({
        where: { id: row.id },
        data: {
          ...(open
            ? {
                status: "CLOSED",
                closedAt: now,
                closeReason: "CLASS_COMPLETED",
              }
            : { scheduledPublishAt: null, scheduledById: null }),
          version: { increment: 1 },
        },
      });
      await recordM05(tx, {
        event: open
          ? M05_EVENTS.assignmentClosed
          : M05_EVENTS.assignmentUnscheduled,
        actorId,
        workspaceId,
        requestId,
        targetType: "Assignment",
        targetId: row.id,
        ...(open
          ? {}
          : { before: { publishAt: row.scheduledPublishAt!.toISOString() } }),
        after: { closeReason: "CLASS_COMPLETED" },
      });
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: !open,
      });
    }
  },
});
