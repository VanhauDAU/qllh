/**
 * Ngữ cảnh truy cập M04 (thiết kế M04 mục 6.2). Không thêm role mới:
 * - Giáo viên: `teacherTransaction` của M02 (`write: true` chặn workspace không
 *   ACTIVE bằng `WORKSPACE_LOCKED`, Q12: workspace khóa chỉ đọc).
 * - Học viên ĐỌC: `studentReadTransaction` (STUDENT, chỉ `app.user_id`) + hàm
 *   projection ở member-access.ts. Học viên không đọc bảng kho (M04-D08).
 * - Worker: `systemTransaction` (quét) rồi `m04SystemWorkspaceTransaction` khi
 *   xử lý từng workspace.
 */
import {
  actorTransaction,
  m02ContextTransaction,
  type Prisma,
} from "@qllh/database";
import { DomainError } from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";

/** Giờ database (`dbNow` của M02): mọi quyết định nghiệp vụ M04 dùng giờ này, không `new Date()`. */
export { dbNow, teacherTransaction, type TeacherScope } from "../../m02/shared";

export async function studentReadTransaction<T>(
  actor: M01Actor,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  if (actor.role !== "STUDENT")
    throw new DomainError("FORBIDDEN", undefined, 403);
  return actorTransaction(actor, work);
}

/**
 * Worker xử lý trong một workspace (dọn, đối soát, đăng hẹn giờ). Gắn
 * `app.workspace_id` để policy `*_workspace` áp dụng như với giáo viên.
 */
export function m04SystemWorkspaceTransaction<T>(
  workspaceId: string,
  requestId: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId },
    work,
  );
}

/** Trạng thái workspace cho lệnh của worker (bỏ qua workspace không ACTIVE). */
export async function workspaceIsActive(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  const workspace = await tx.workspace.findFirst({
    where: { id: workspaceId },
    select: { status: true },
  });
  return workspace?.status === "ACTIVE";
}
