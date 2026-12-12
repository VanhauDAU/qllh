import type { Prisma } from "@qllh/database";
import { nextCode } from "../../m02/shared";

/** Mã bài tập BT001… tuần tự trong workspace. */
export function nextAssignmentCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  return nextCode(tx, workspaceId, "BT");
}

/** Mã bài nộp BN001… (chạy được trong ngữ cảnh MEMBER). */
export function nextSubmissionCode(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  return nextCode(tx, workspaceId, "BN");
}
