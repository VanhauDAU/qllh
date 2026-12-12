import type { Prisma } from "@qllh/database";

/** Giữ trạng thái ACTIVE đến cuối giao dịch, kể cả khi Admin đang khóa workspace. */
export async function lockActiveWorkspace(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  const [workspace] = await tx.$queryRaw<{ ownerId: string }[]>`
    SELECT "ownerId" FROM "Workspace"
    WHERE id = ${workspaceId} AND status = 'ACTIVE'
    FOR SHARE`;
  return workspace;
}

/** Chỉ ghi mã đã lọc. Thông báo lỗi từ DB có thể chứa dữ liệu nghiệp vụ. */
export function workerErrorCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,60}$/.test(code)
    ? code
    : "UNKNOWN";
}
