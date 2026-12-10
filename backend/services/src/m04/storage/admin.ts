/**
 * Tình trạng lưu trữ M04 cho trang Lưu trữ của Admin (thiết kế 12.5,
 * STORAGE-051/052): chỉ số đếm, không tên tệp, không mở nội dung.
 */
import { actorTransaction, systemTransaction } from "@qllh/database";
import type { MediaPurpose } from "@qllh/domain";
import { requireAdmin, type M01Actor } from "../../m01/shared";
import { dbNow } from "../shared";

const M04_OWNED: MediaPurpose[] = [
  "DOCUMENT_FILE",
  "DOCUMENT_THUMB",
  "JOURNAL_IMAGE",
];
const DAY_MS = 86_400_000;

export type M04StorageHealth = {
  /** Máy quét virus: không triển khai (quyết định 10/12/2026). */
  scanner: "NOT_DEPLOYED";
  pendingUploads: number;
  processing: number;
  retrying: number;
  missingObjects: number;
  rejected7d: number;
  lastReconciledAt: Date | null;
  reconcileFixes7d: number;
  journalBytes: bigint;
};

export async function getM04StorageHealth(
  actor: M01Actor,
): Promise<M04StorageHealth> {
  requireAdmin(actor);
  const [audit, counts] = await Promise.all([
    actorTransaction(actor, async (tx) => {
      const since = new Date((await dbNow(tx)).getTime() - 7 * DAY_MS);
      const [fixes, usage] = await Promise.all([
        tx.auditEvent.count({
          where: {
            action: "storage.usage.reconciled",
            createdAt: { gte: since },
          },
        }),
        tx.workspaceUsage.aggregate({
          _max: { reconciledAt: true },
          _sum: { journalBytes: true },
        }),
      ]);
      return { fixes, usage };
    }),
    systemTransaction(actor.requestId, async (tx) => {
      const since = new Date((await dbNow(tx)).getTime() - 7 * DAY_MS);
      const base = { purpose: { in: M04_OWNED } };
      const [pendingUploads, processing, retrying, missingObjects, rejected7d] =
        await Promise.all([
          tx.mediaAsset.count({ where: { ...base, status: "PENDING" } }),
          tx.mediaAsset.count({
            where: { ...base, status: { in: ["UPLOADED", "SCANNING"] } },
          }),
          tx.mediaAsset.count({
            where: { ...base, status: "FAILED", nextAttemptAt: { not: null } },
          }),
          tx.mediaAsset.count({
            where: { ...base, status: "FAILED", nextAttemptAt: null },
          }),
          tx.mediaAsset.count({
            where: { ...base, status: "REJECTED", updatedAt: { gte: since } },
          }),
        ]);
      return {
        pendingUploads,
        processing,
        retrying,
        missingObjects,
        rejected7d,
      };
    }),
  ]);
  return {
    scanner: "NOT_DEPLOYED",
    ...counts,
    lastReconciledAt: audit.usage._max.reconciledAt ?? null,
    reconcileFixes7d: audit.fixes,
    journalBytes: audit.usage._sum.journalBytes ?? 0n,
  };
}
