/**
 * Khung trang chi tiết lớp của học viên (M03): thông tin đầu trang theo một
 * membership của chính học viên. RLS `membership_student_self` giới hạn hàng;
 * không trả danh sách bạn học hay ghi chú nội bộ (thiết kế M03 mục 13).
 */
import { memberContextTransaction, studentTransaction } from "@qllh/database";

type StudentActor = {
  id: string;
  role: "STUDENT";
  email: string;
  requestId?: string;
};

export async function getMemberClass(
  actor: StudentActor,
  membershipId: string,
) {
  return studentTransaction(actor, async (tx) => {
    const row = await tx.membership.findFirst({
      where: { id: membershipId, student: { userId: actor.id } },
      select: {
        id: true,
        status: true,
        joinedAt: true,
        endedAt: true,
        classId: true,
        student: { select: { code: true } },
        classroom: {
          select: {
            code: true,
            name: true,
            status: true,
            mode: true,
            location: true,
            timezone: true,
            expectedStart: true,
            expectedEnd: true,
            course: { select: { name: true } },
            workspace: { select: { name: true } },
          },
        },
      },
    });
    if (!row) return null;
    return {
      membershipId: row.id,
      classId: row.classId,
      status: row.status,
      joinedAt: row.joinedAt,
      endedAt: row.endedAt,
      studentCode: row.student.code,
      classCode: row.classroom.code,
      className: row.classroom.name,
      classStatus: row.classroom.status,
      courseName: row.classroom.course.name,
      workspaceName: row.classroom.workspace.name,
      mode: row.classroom.mode,
      location: row.classroom.location,
      timezone: row.classroom.timezone,
      expectedStart: row.classroom.expectedStart,
      expectedEnd: row.classroom.expectedEnd,
    };
  });
}

/**
 * Màu chủ đạo mà giáo viên cấu hình cho workspace (Cài đặt workspace → Giao
 * diện), dùng cho cổng học viên để hai bên cùng một bộ màu. Học viên có thể
 * học ở nhiều workspace: lấy workspace của lớp đang học tham gia gần nhất,
 * không có lớp đang học thì lấy lớp tham gia gần nhất. Chỉ đọc qua ngữ cảnh
 * MEMBER (membership đã được xác minh thuộc actor), không đọc hồ sơ khác.
 */
export async function getMemberBrandColor(actor: StudentActor) {
  const membership = await studentTransaction(actor, async (tx) => {
    const own = { student: { userId: actor.id } };
    return (
      (await tx.membership.findFirst({
        where: { ...own, status: "ACTIVE" },
        orderBy: { joinedAt: "desc" },
        select: { id: true },
      })) ??
      (await tx.membership.findFirst({
        where: own,
        orderBy: { joinedAt: "desc" },
        select: { id: true },
      }))
    );
  });
  if (!membership) return null;
  const result = await memberContextTransaction(
    actor,
    membership.id,
    (tx, { workspaceId }) =>
      tx.workspaceProfile.findUnique({
        where: { workspaceId },
        select: { brandColor: true },
      }),
  );
  return result.found ? (result.value?.brandColor ?? null) : null;
}
