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
  m05SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";
import { lockActiveWorkspace, workerErrorCode } from "./common";

const DAY_MS = 86_400_000;
const PAGE_SIZE = 100;

/** `targetId` null = cả workspace. Mỗi trang lấy lại khóa từ đầu. */
async function orphanUnusedFiles(
  workspaceId: string,
  requestId: string,
  targetId: string | null,
) {
  let afterId: string | null = null;
  let files = 0;
  for (;;) {
    const [page]: { lastId: string; scanned: number; orphaned: number }[] =
      await m05SystemWorkspaceTransaction(
        workspaceId,
        requestId,
        (tx) => tx.$queryRaw`
          SELECT * FROM m05_orphan_file_page(
            ${targetId}::text, ${afterId}::text, ${PAGE_SIZE}::integer
          )`,
      );
    if (!page) return files;
    files += page.orphaned;
    if (page.scanned < PAGE_SIZE) return files;
    afterId = page.lastId;
  }
}

/** Sau khi học viên nộp: tệp chỉ còn ở bài đã bị thay không dùng nữa. */
export async function m05CleanupForOutbox(event: OutboxLike) {
  if (event.type !== M05_EVENTS.submissionSubmitted) return 0;
  const payload = payloadOf(event);
  const workspaceId = str(payload.workspaceId);
  const targetId = str(payload.targetId);
  if (!workspaceId || !targetId) return 0;
  return orphanUnusedFiles(workspaceId, `outbox:${event.id}`, targetId);
}

function staleDraft(
  workspaceId: string,
  cutoff: Date,
): Prisma.SubmissionWhereInput {
  return {
    workspaceId,
    draftAttemptId: { not: null },
    target: {
      assignment: {
        trashedAt: null,
        OR: [
          { status: "CLOSED", closedAt: { lt: cutoff } },
          { status: "WITHDRAWN", withdrawnAt: { lt: cutoff } },
        ],
      },
    },
  };
}

/** Nháp của bài đã đóng hoặc thu hồi quá hạn giữ: không nộp được nữa. */
async function deleteStaleDrafts(
  workspaceId: string,
  requestId: string,
  cutoff: Date,
) {
  const stale = staleDraft(workspaceId, cutoff);
  let afterId: string | undefined;
  let deleted = 0;
  for (;;) {
    const rows = await m05SystemWorkspaceTransaction(
      workspaceId,
      requestId,
      (tx) =>
        tx.submission.findMany({
          where: { ...stale, id: { gt: afterId } },
          orderBy: { id: "asc" },
          take: PAGE_SIZE,
          select: {
            id: true,
            targetId: true,
            target: {
              select: { assignment: { select: { id: true, classId: true } } },
            },
          },
        }),
    );
    for (const row of rows) {
      const { id: assignmentId, classId } = row.target.assignment;
      try {
        deleted += await m05SystemWorkspaceTransaction(
          workspaceId,
          requestId,
          async (tx) => {
            if (!(await lockActiveWorkspace(tx, workspaceId))) return 0;
            await tx.$queryRaw`SELECT 1 FROM "Classroom"
              WHERE "workspaceId" = ${workspaceId} AND id = ${classId} FOR SHARE`;
            await tx.$queryRaw`SELECT 1 FROM "Assignment"
              WHERE "workspaceId" = ${workspaceId} AND id = ${assignmentId} FOR SHARE`;
            await tx.$queryRaw`SELECT 1 FROM "AssignmentTarget"
              WHERE "workspaceId" = ${workspaceId} AND id = ${row.targetId} FOR SHARE`;
            await tx.$queryRaw`SELECT 1 FROM "Submission"
              WHERE "workspaceId" = ${workspaceId} AND id = ${row.id} FOR UPDATE`;
            const current = await tx.submission.findFirst({
              where: { ...stale, id: row.id },
              select: { draftAttemptId: true },
            });
            const attemptId = current?.draftAttemptId;
            if (!attemptId) return 0;
            await tx.$queryRaw`SELECT 1 FROM "SubmissionAttempt"
              WHERE "workspaceId" = ${workspaceId} AND id = ${attemptId} FOR UPDATE`;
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
      } catch (error) {
        console.warn("M05 stale draft cleanup failed", {
          assignmentId,
          submissionId: row.id,
          errorCode: workerErrorCode(error),
        });
      }
    }
    if (rows.length < PAGE_SIZE) return deleted;
    afterId = rows.at(-1)!.id;
  }
}

/** Một workspace, mỗi ngày; workspace bị khóa giữ nguyên dữ liệu. */
export async function cleanupM05Workspace(
  workspaceId: string,
  requestId: string,
) {
  const now = await m05SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    async (tx) =>
      (await workspaceIsActive(tx, workspaceId)) ? dbNow(tx) : null,
  );
  if (!now) return { drafts: 0, files: 0 };
  const cutoff = new Date(now.getTime() - M05_LIMITS.closedDraftDays * DAY_MS);
  const drafts = await deleteStaleDrafts(workspaceId, requestId, cutoff);
  const files = await orphanUnusedFiles(workspaceId, requestId, null);
  return { drafts, files };
}

registerStorageDailyTask("m05.cleanup", cleanupM05Workspace);
