/**
 * Ghi `CompletionMaterial` khi kết thúc lớp ở chế độ MATERIALS_AND_RESULTS
 * (M04-D12). Hiệu ứng `m04.materials.documents` (kho) gọi hàm này trong
 * transaction kết thúc lớp của M02; `completedAt` = `CompletionContext.now` (khớp CompletionSnapshot).
 */
import type { Prisma } from "@qllh/database";

export type CompletionMaterialInput = {
  kind: "DOCUMENT";
  shareId: string;
  versionId: string;
};

export async function recordCompletionMaterial(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    classId: string;
    completedAt: Date;
    items: readonly CompletionMaterialInput[];
  },
) {
  if (!input.items.length) return 0;
  const result = await tx.completionMaterial.createMany({
    data: input.items.map((item) => ({
      workspaceId: input.workspaceId,
      classId: input.classId,
      completedAt: input.completedAt,
      ...item,
    })),
  });
  return result.count;
}
