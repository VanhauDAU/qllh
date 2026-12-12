/**
 * Dọn nháp và tệp thừa của M05 (R-09, STORAGE-040, thiết kế mục 14). Chỉ chuyển
 * tệp sang `ORPHANED`; việc xóa sau thời gian chờ là của dọn M04.
 */
import type { Prisma } from "@qllh/database";
import { M05_EVENTS, M05_LIMITS } from "@qllh/domain";
import { payloadOf, str, type OutboxLike } from "../../m03/worker/common";
import { registerStorageDailyTask } from "../../m04/storage/lifecycle";
import {
  dbNow,
  lockWorkspaceShared,
  m05SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";

type Tx = Prisma.TransactionClient;
const DAY_MS = 86_400_000;

/** `targetId` null = cả workspace. */
async function orphanUnusedFiles(
  tx: Tx,
  workspaceId: string,
  targetId: string | null,
) {
  const rows = await tx.$queryRaw<Array<{ assetId: string }>>`
    SELECT "assetId" FROM m05_unused_files(${targetId}::text)`;
  if (!rows.length) return 0;
  const changed = await tx.mediaAsset.updateMany({
    where: {
      workspaceId,
      id: { in: rows.map((row) => row.assetId) },
      status: "READY",
    },
    data: { status: "ORPHANED" },
  });
  return changed.count;
}

/** Sau khi học viên nộp: tệp chỉ còn ở bài đã bị thay không dùng nữa. */
export async function m05CleanupForOutbox(event: OutboxLike) {
  if (event.type !== M05_EVENTS.submissionSubmitted) return 0;
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  const targetId = str(payload.targetId);
  if (!workspaceId || !targetId) return 0;
  return m05SystemWorkspaceTransaction(
    workspaceId,
    `outbox:${event.id}`,
    (tx) => orphanUnusedFiles(tx, workspaceId, targetId),
  );
}

/** Nháp của bài đã đóng hoặc thu hồi quá hạn giữ: không nộp được nữa. */
async function deleteStaleDrafts(workspaceId: string, requestId: string) {
  const stale = (tx: Tx, cutoff: Date, id?: string) =>
    tx.submission.findMany({
      where: {
        workspaceId,
        ...(id ? { id } : {}),
        draftAttemptId: { not: null },
        target: {
          assignment: {
            OR: [
              { status: "CLOSED", closedAt: { lt: cutoff } },
              { status: "WITHDRAWN", withdrawnAt: { lt: cutoff } },
            ],
          },
        },
      },
      select: {
        id: true,
        draftAttemptId: true,
        target: { select: { assignmentId: true } },
      },
    });
  const { rows, cutoff } = await m05SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    async (tx) => {
      const cutoff = new Date(
        (await dbNow(tx)).getTime() - M05_LIMITS.closedDraftDays * DAY_MS,
      );
      return { cutoff, rows: await stale(tx, cutoff) };
    },
  );
  let deleted = 0;
  for (const row of rows)
    deleted += await m05SystemWorkspaceTransaction(
      workspaceId,
      requestId,
      async (tx) => {
        // Cùng thứ tự khóa với lệnh mở lại bài và lệnh nộp của học viên.
        await lockWorkspaceShared({ tx, workspaceId });
        await tx.$queryRaw`SELECT 1 FROM "Assignment"
          WHERE id = ${row.target.assignmentId} FOR SHARE`;
        await tx.$queryRaw`SELECT 1 FROM "Submission"
          WHERE id = ${row.id} FOR UPDATE`;
        const [current] = await stale(tx, cutoff, row.id);
        const attemptId = current?.draftAttemptId;
        if (!attemptId) return 0;
        await tx.submission.update({
          where: { id: row.id },
          data: { draftAttemptId: null, version: { increment: 1 } },
        });
        await tx.submissionFile.deleteMany({
          where: { workspaceId, attemptId },
        });
        await tx.submissionAttempt.delete({ where: { id: attemptId } });
        return 1;
      },
    );
  return deleted;
}

/** Một workspace, mỗi ngày; workspace bị khóa giữ nguyên dữ liệu. */
export async function cleanupM05Workspace(
  workspaceId: string,
  requestId: string,
) {
  const active = await m05SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    (tx) => workspaceIsActive(tx, workspaceId),
  );
  if (!active) return { drafts: 0, files: 0 };
  const drafts = await deleteStaleDrafts(workspaceId, requestId);
  const files = await m05SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    (tx) => orphanUnusedFiles(tx, workspaceId, null),
  );
  return { drafts, files };
}

registerStorageDailyTask("m05.cleanup", cleanupM05Workspace);
