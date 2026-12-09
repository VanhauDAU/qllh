/**
 * Khung trang chi tiết lớp của học viên (M03): thông tin đầu trang theo một
 * membership của chính học viên. RLS `membership_student_self` giới hạn hàng;
 * không trả danh sách bạn học hay ghi chú nội bộ (thiết kế M03 mục 13).
 */
import { studentTransaction } from "@qllh/database";

export async function getMemberClass(
  actor: { id: string; role: "STUDENT"; email: string; requestId?: string },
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
    };
  });
}
