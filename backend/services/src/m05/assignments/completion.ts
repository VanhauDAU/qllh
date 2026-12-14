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
import {
  pendingSchedule,
  scheduledAssignments,
  stopRelease,
} from "./release-store";

registerCompletionEffect({
  key: "m05.assignments",
  async preview({ tx, workspaceId, classId }) {
    const [open, scheduled, counts] = await Promise.all([
      tx.assignment.count({
        where: { workspaceId, classId, status: "PUBLISHED", trashedAt: null },
      }),
      tx.assignment.count({
        where: {
          workspaceId,
          classId,
          status: "DRAFT",
          trashedAt: null,
          ...scheduledAssignments,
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
        trashedAt: null,
        OR: [
          { status: "PUBLISHED" },
          { status: "DRAFT", ...scheduledAssignments },
        ],
      },
      select: {
        id: true,
        status: true,
        releases: {
          where: pendingSchedule,
          select: { id: true, publishAt: true, assignmentId: true },
        },
      },
      orderBy: { id: "asc" },
    });
    for (const row of rows) {
      if (row.status === "DRAFT") {
        for (const release of row.releases)
          await stopRelease(
            { tx, workspaceId },
            { ...release, classId },
            { actorId, requestId },
            "CANCELLED",
            ["CLASS_COMPLETED"],
            false,
          );
        continue;
      }
      await tx.assignment.update({
        where: { id: row.id },
        data: {
          status: "CLOSED",
          closedAt: now,
          closeReason: "CLASS_COMPLETED",
          version: { increment: 1 },
        },
      });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentClosed,
        actorId,
        workspaceId,
        requestId,
        targetType: "Assignment",
        targetId: row.id,
        after: { closeReason: "CLASS_COMPLETED" },
      });
      await signalAssignment(tx, row.id, "assignments_changed");
    }
  },
});
