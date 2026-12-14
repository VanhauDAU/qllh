/**
 * Ngữ cảnh truy cập M05 (thiết kế M05 mục 6.2). Không thêm role mới:
 * - Giáo viên: `teacherTransaction` (`write: true` chặn workspace khóa).
 * - Học viên ĐỌC: `studentReadTransaction` + projection ở member-access.ts.
 * - Học viên GHI: `memberTransaction` (MEMBER, đúng một membership) + hàm ở
 *   member-write.ts. Học viên không có quyền trên bảng M05.
 * - Worker: `systemTransaction` để quét, `m05SystemWorkspaceTransaction` để xử
 *   lý từng workspace.
 */
import type { Prisma } from "@qllh/database";
import { m05Error } from "./errors";

export {
  dbNow,
  m04SystemWorkspaceTransaction as m05SystemWorkspaceTransaction,
  studentReadTransaction,
  teacherTransaction,
  workspaceIsActive,
  type TeacherScope,
} from "../../m04/shared";
export { memberTransaction, type MemberScope } from "../../m03/shared/context";

type Scope = { tx: Prisma.TransactionClient; workspaceId: string };

/**
 * Khóa đầu tiên của mọi lệnh ghi M05. Các INSERT sau đó đều chạm khóa ngoại tới
 * Workspace; coordinator M02 giữ Workspace FOR UPDATE rồi mới khóa lớp, nên lấy
 * khóa này muộn sẽ deadlock với vào lớp, tạm nghỉ, kết thúc lớp.
 */
export async function lockWorkspaceShared({ tx, workspaceId }: Scope) {
  await tx.$queryRaw`SELECT 1 FROM "Workspace"
    WHERE id = ${workspaceId} FOR KEY SHARE`;
}

/**
 * Khóa bài để đổi trạng thái/đề/hạn. Thứ tự cố định Workspace (KEY SHARE) → Lớp
 * (SHARE) → Bài (UPDATE): coordinator của M02 khóa lớp FOR UPDATE trước khi đụng
 * tới bài, nên khóa ngược thứ tự sẽ deadlock. Không có bài → 404.
 */
export async function lockAssignment(
  { tx, workspaceId }: Scope,
  id: string,
  { includeTrash = false }: { includeTrash?: boolean } = {},
) {
  const where = { id, workspaceId, trashedAt: includeTrash ? undefined : null };
  const found = await tx.assignment.findFirst({
    where,
    select: { classId: true },
  });
  if (!found) throw m05Error("ASSIGNMENT_NOT_FOUND");
  await lockWorkspaceShared({ tx, workspaceId });
  await tx.$queryRaw`SELECT 1 FROM "Classroom"
    WHERE "workspaceId" = ${workspaceId} AND id = ${found.classId} FOR SHARE`;
  await tx.$queryRaw`SELECT 1 FROM "Assignment"
    WHERE "workspaceId" = ${workspaceId} AND id = ${id} FOR UPDATE`;
  const assignment = await tx.assignment.findFirst({
    where,
    include: { classroom: { select: { status: true, timezone: true } } },
  });
  // Bài có thể đã vào thùng rác trong lúc chờ khóa.
  if (!assignment) throw m05Error("ASSIGNMENT_NOT_FOUND");
  return assignment;
}

/**
 * Khóa một học viên được giao bài (gia hạn riêng, yêu cầu nộp lại, trả kết
 * quả). Cùng thứ tự với `m05_member_lock` phía học viên: Workspace (KEY SHARE)
 * → Bài (SHARE) → Đối tượng (UPDATE) → Bài nộp (UPDATE).
 */
export async function lockTarget({ tx, workspaceId }: Scope, id: string) {
  const found = await tx.assignmentTarget.findFirst({
    where: { id, workspaceId, assignment: { trashedAt: null } },
    select: { assignmentId: true },
  });
  if (!found) throw m05Error("TARGET_NOT_FOUND");
  await lockWorkspaceShared({ tx, workspaceId });
  await tx.$queryRaw`SELECT 1 FROM "Assignment"
    WHERE "workspaceId" = ${workspaceId} AND id = ${found.assignmentId} FOR SHARE`;
  await tx.$queryRaw`SELECT 1 FROM "AssignmentTarget"
    WHERE "workspaceId" = ${workspaceId} AND id = ${id} FOR UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM "Submission"
    WHERE "workspaceId" = ${workspaceId} AND "targetId" = ${id} FOR UPDATE`;
  const target = await tx.assignmentTarget.findFirst({
    where: { id, workspaceId, assignment: { trashedAt: null } },
    include: {
      assignment: { include: { classroom: { select: { status: true } } } },
      membership: { select: { status: true } },
      submission: { include: { currentAttempt: true } },
      resubmits: { where: { status: "OPEN" } },
    },
  });
  if (!target) throw m05Error("TARGET_NOT_FOUND");
  return target;
}
