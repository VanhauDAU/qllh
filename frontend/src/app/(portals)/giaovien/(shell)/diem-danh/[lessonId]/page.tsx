import { redirect } from "next/navigation";
import { getLessonAttendance } from "@qllh/services";
import { getRequestActor } from "@/features/portals/shared/viewer";
import { attendanceHref } from "@/features/m03/attendance/links";

/**
 * URL cũ: điểm danh từng buổi nay nằm trong tab Điểm danh của lớp (chế độ
 * "Buổi", ADR 0013 — một nơi duy nhất để điểm danh). Chỉ chuyển hướng; buổi
 * không đọc được (sai quyền, không tồn tại) thì về trang Điểm danh tổng hợp.
 */
export default async function LessonAttendanceRedirect({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  const classId = await getRequestActor()
    .then((actor) =>
      actor.role === "TEACHER"
        ? getLessonAttendance(actor, lessonId).then((r) => r.lesson.classId)
        : null,
    )
    .catch(() => null);
  redirect(classId ? attendanceHref(classId, lessonId) : "/giaovien/diem-danh");
}
