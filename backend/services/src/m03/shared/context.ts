/**
 * Ngữ cảnh truy cập M03 dùng chung (thiết kế M03 mục 6.2, 8.1).
 * - Giáo viên: dùng `teacherTransaction` của M02.
 * - Học viên ĐỌC: `studentTransaction` (STUDENT) + hàm projection ở projection.ts.
 * - Học viên GHI: `memberTransaction` (MEMBER) — không tự `set_config`.
 */
import { memberContextTransaction, type Prisma } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";
import { m03Error } from "./errors";

export type MemberScope = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  membershipId: string;
  actor: M01Actor;
};

/**
 * Mở transaction MEMBER cho đúng một membership của học viên. Membership không
 * thuộc tài khoản → 404 (không lộ sự tồn tại). Kiểm tra trạng thái tài khoản,
 * workspace, lớp, membership là việc của từng lệnh (bảng 8.1).
 */
export async function memberTransaction<T>(
  actor: M01Actor,
  membershipId: string,
  work: (scope: MemberScope) => Promise<T>,
) {
  if (actor.role !== "STUDENT")
    throw new DomainError("FORBIDDEN", undefined, 403);
  const result = await memberContextTransaction(
    actor,
    membershipId,
    (tx, context) => work({ tx, actor, ...context }),
  );
  if (!result.found) throw m03Error("MEMBERSHIP_NOT_FOUND");
  return result.value;
}

/**
 * Trạng thái dùng để chặn lệnh ghi của học viên (STUDENT-031/032, SCHEDULE-052):
 * workspace ACTIVE, lớp ACTIVE, membership đúng trạng thái yêu cầu.
 */
export async function loadMemberState(scope: MemberScope) {
  const membership = await scope.tx.membership.findFirst({
    where: { id: scope.membershipId },
    select: {
      id: true,
      status: true,
      classId: true,
      studentId: true,
      keepSeat: true,
      classroom: { select: { status: true, timezone: true } },
    },
  });
  const workspace = await scope.tx.workspace.findFirst({
    where: { id: scope.workspaceId },
    select: { status: true },
  });
  if (!membership || !workspace) throw m03Error("MEMBERSHIP_NOT_FOUND");
  return {
    membership,
    classStatus: membership.classroom.status,
    timezone: membership.classroom.timezone,
    workspaceStatus: workspace.status,
  };
}
