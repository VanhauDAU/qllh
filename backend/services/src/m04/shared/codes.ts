import type { Prisma } from "@qllh/database";
import { nextCode } from "../../m02/shared";

/** Mã tài liệu TL001… tuần tự trong workspace (CodeCounter series TL). */
export function nextDocumentCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  return nextCode(tx, workspaceId, "TL");
}
