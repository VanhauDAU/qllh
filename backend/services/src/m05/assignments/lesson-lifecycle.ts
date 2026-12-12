import { registerLessonHook } from "../../m03/shared/lesson-hooks";
import { pendingSchedule, stopRelease } from "./release-store";

registerLessonHook({
  key: "m05.assignment-schedules",
  async onChange({ tx, workspaceId, actorId, requestId }, change) {
    if (change.kind !== "cancelled") return;
    // M03 giữ khóa ghi của lớp. Worker và lệnh hẹn lấy khóa chia sẻ
    // của lớp trước bài, nên không thể thay đổi lịch trong lúc hủy buổi.
    const pending = await tx.assignmentRelease.findMany({
      where: {
        workspaceId,
        ...pendingSchedule,
        lessonId: { in: [...change.lessonIds] },
      },
      orderBy: { assignmentId: "asc" },
      select: {
        id: true,
        assignmentId: true,
        publishAt: true,
        assignment: { select: { classId: true } },
      },
    });
    for (const release of pending) {
      await stopRelease(
        { tx, workspaceId },
        { ...release, classId: release.assignment.classId },
        { actorId, requestId },
        "CANCELLED",
        ["LINKED_LESSON_CANCELLED"],
        true,
      );
    }
  },
});
