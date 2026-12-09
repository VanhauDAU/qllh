import type { Prisma } from "@qllh/database";
import { formatCode, type CodeSeries } from "@qllh/domain";

/**
 * Cấp mã hiển thị tăng dần theo workspace (KH, L, DK, LM, HV, HP). Upsert
 * nguyên tử nên không cần khóa riêng; số đã cấp không tái sử dụng kể cả khi
 * transaction sau đó rollback thì số cũng rollback theo (không lỗ hổng trùng).
 */
export async function nextCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  series: CodeSeries,
) {
  const [row] = await tx.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "CodeCounter" ("workspaceId", series, "nextValue", "updatedAt")
    VALUES (${workspaceId}, ${series}, 2, now())
    ON CONFLICT ("workspaceId", series)
    DO UPDATE SET "nextValue" = "CodeCounter"."nextValue" + 1, "updatedAt" = now()
    RETURNING "nextValue" - 1 AS value`;
  return formatCode(series, row!.value);
}
