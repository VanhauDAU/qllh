import type { Prisma } from "@qllh/database";

/**
 * Thư mục gốc của kho (một/ workspace, thiết kế 8.8). Migration đã backfill cho
 * workspace có sẵn; workspace mới tạo root lần đầu dùng kho. Partial unique
 * `folder_root` chặn hai root khi hai request chạy đua (ON CONFLICT bỏ qua).
 */
export async function ensureLibraryRoot(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  actorId: string,
) {
  const existing = await tx.folder.findFirst({
    where: { workspaceId, isRoot: true },
    select: { id: true },
  });
  if (existing) return existing.id;
  await tx.$executeRaw`
    INSERT INTO "Folder" ("id", "workspaceId", "parentId", "isRoot", "name", "normalizedName", "depth", "createdById", "updatedAt")
    VALUES (${`root_${workspaceId}`}, ${workspaceId}, NULL, true, 'Tài liệu', 'tài liệu', 0, ${actorId}, now())
    ON CONFLICT DO NOTHING`;
  const root = await tx.folder.findFirst({
    where: { workspaceId, isRoot: true },
    select: { id: true },
  });
  if (!root) throw new Error("LIBRARY_ROOT_MISSING");
  return root.id;
}
