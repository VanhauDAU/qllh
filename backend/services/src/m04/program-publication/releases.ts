/**
 * Worker mở nội dung đến hạn (F04). Mỗi yêu cầu một transaction, khóa theo
 * đúng thứ tự của lệnh giáo viên rồi đọc lại mọi điều kiện. KHÔNG đọc bản soạn:
 * chỉ mở đúng bản đã chốt lúc giáo viên xác nhận.
 */
import { systemTransaction } from "@qllh/database";
import {
  lessonPublishBlock,
  M04_EVENTS,
  PROGRAM_PUBLICATION_LIMITS,
  programReleaseDueAt,
  programRetryDelayMinutes,
  type ProgramReleaseReason,
} from "@qllh/domain";
import { lockClass, lockLessons } from "../../m03/schedule/common";
import {
  dbNow,
  m04SystemWorkspaceTransaction,
  signalProgramPublication,
} from "../shared";
import { programContentHash } from "./content";
import {
  auditProgram,
  cancelPendingReleases,
  finishRelease,
  loadPublicationStates,
  releaseAudit,
  stateKey,
  updatePublication,
  type Tx,
} from "./store";

type DueRelease = { id: string; workspaceId: string; lessonId: string };
export type ReleaseOutcome =
  "PUBLISHED" | "CANCELLED" | "WAITING" | "FAILED" | "RETRY" | "SKIPPED";

export type ReleaseHooks = {
  /** Chèn lỗi để kiểm thử rollback; production không truyền. */
  beforeCommit?: (tx: Tx, release: DueRelease) => Promise<void>;
  /** Ghi log có cấu trúc: chỉ định danh và số đo, không nội dung. */
  onOutcome?: (entry: Record<string, unknown>) => void;
};

function duePage(
  requestId: string,
  cursor: { dueAt: Date; id: string } | null,
) {
  return systemTransaction(requestId, async (tx) => {
    const now = await dbNow(tx);
    return tx.lessonPlanRelease.findMany({
      where: {
        status: "PENDING",
        dueAt: { lte: now },
        nextAttemptAt: { lte: now },
        ...(cursor
          ? {
              OR: [
                { dueAt: { gt: cursor.dueAt } },
                { dueAt: cursor.dueAt, id: { gt: cursor.id } },
              ],
            }
          : {}),
      },
      select: { id: true, workspaceId: true, lessonId: true, dueAt: true },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
      take: PROGRAM_PUBLICATION_LIMITS.releaseScanSize,
    });
  });
}

async function processRelease(
  due: DueRelease,
  requestId: string,
  hooks: ReleaseHooks,
): Promise<ReleaseOutcome> {
  const { workspaceId, lessonId } = due;
  return m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const found = await tx.lesson.findFirst({
      where: { workspaceId, id: lessonId },
      select: { classId: true },
    });
    if (!found) return "SKIPPED";
    return lockClass(tx, workspaceId, [found.classId], async (lock) => {
      const lesson = (await lockLessons(tx, workspaceId, [lessonId])).get(
        lessonId,
      );
      const before = (
        await loadPublicationStates(tx, workspaceId, [lessonId])
      ).get(lessonId)!;
      const pending = before.pending;
      // Đã hủy, đã thay hoặc worker khác vừa mở: không làm gì.
      if (!lesson || !pending || pending.id !== due.id) return "SKIPPED";
      const { now } = lock;
      const actor = { id: null, requestId };
      const signal = async () => {
        const after = (
          await loadPublicationStates(tx, workspaceId, [lessonId])
        ).get(lessonId)!;
        await signalProgramPublication(tx, {
          workspaceId,
          classId: found.classId,
          memberVisible: stateKey(before) !== stateKey(after),
        });
      };

      const blocked: ProgramReleaseReason | null =
        lock.workspace.status !== "ACTIVE"
          ? "WORKSPACE_LOCKED"
          : lessonPublishBlock(lock.classes.get(found.classId)!.status, lesson);
      if (blocked) {
        await cancelPendingReleases(tx, {
          actor,
          workspaceId,
          where: { id: pending.id },
          reasonCode: blocked,
          now,
        });
        await signal();
        return "CANCELLED";
      }

      // Đổi lịch đã cập nhật dueAt trong transaction của nó; tính lại ở đây để
      // không bao giờ mở sớm dù dueAt đọc lúc quét đã cũ (EX20, EX64).
      const dueAt =
        pending.mode === "ON_COMPLETION" && lesson.status === "COMPLETED"
          ? pending.dueAt
          : programReleaseDueAt(pending, lesson);
      if (!dueAt || dueAt.getTime() > now.getTime()) {
        if (dueAt?.getTime() !== pending.dueAt?.getTime())
          await tx.lessonPlanRelease.updateMany({
            where: { workspaceId, id: pending.id, status: "PENDING" },
            data: { dueAt },
          });
        return "WAITING";
      }

      if (
        programContentHash(pending.revision) !== pending.revision.contentHash
      ) {
        await failRelease(tx, due, requestId, "REVISION_INVALID", now);
        await signal();
        return "FAILED";
      }

      await finishRelease(tx, {
        workspaceId,
        releaseId: pending.id,
        status: "PUBLISHED",
        now,
      });
      const publication = await updatePublication(tx, {
        workspaceId,
        lessonId,
        actorId: null,
        data: {
          visibility: "VISIBLE",
          currentRevisionId: pending.revisionId,
          publishedAt: now,
        },
      });
      await auditProgram(tx, {
        actor,
        workspaceId,
        lessonId,
        event: M04_EVENTS.programPublished,
        after: {
          ...releaseAudit(pending),
          requestedById: pending.requestedById,
          publicationVersion: publication.version,
        },
      });
      await signal();
      await hooks.beforeCommit?.(tx, due);
      return "PUBLISHED";
    });
  });
}

async function failRelease(
  tx: Tx,
  due: DueRelease,
  requestId: string,
  reasonCode: ProgramReleaseReason,
  now: Date,
) {
  const pending = (
    await loadPublicationStates(tx, due.workspaceId, [due.lessonId])
  ).get(due.lessonId)!.pending;
  if (!pending || pending.id !== due.id) return false;
  await finishRelease(tx, {
    workspaceId: due.workspaceId,
    releaseId: due.id,
    status: "FAILED",
    reasonCode,
    now,
  });
  const publication = await updatePublication(tx, {
    workspaceId: due.workspaceId,
    lessonId: due.lessonId,
    actorId: null,
  });
  await auditProgram(tx, {
    actor: { id: null, requestId },
    workspaceId: due.workspaceId,
    lessonId: due.lessonId,
    event: M04_EVENTS.programReleaseFailed,
    after: {
      ...releaseAudit(pending),
      reasonCode,
      publicationVersion: publication.version,
    },
  });
  return true;
}

/** Mã lỗi ngắn, an toàn để lưu: không có thông điệp hay nội dung. */
function safeErrorCode(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Za-z0-9_.-]{1,60}$/.test(code)
    ? code
    : "UNKNOWN";
}

/**
 * Ghi lần thử lỗi trong transaction riêng (lần mở đã rollback). Hết số lần thử
 * thì FAILED; giáo viên hẹn hoặc công bố lại, không sửa yêu cầu cũ.
 */
async function recordFailure(
  due: DueRelease,
  requestId: string,
  error: unknown,
): Promise<ReleaseOutcome> {
  return m04SystemWorkspaceTransaction(
    due.workspaceId,
    requestId,
    async (tx) => {
      const lesson = await tx.lesson.findFirst({
        where: { workspaceId: due.workspaceId, id: due.lessonId },
        select: { classId: true },
      });
      if (!lesson) return "SKIPPED";
      return lockClass(tx, due.workspaceId, [lesson.classId], async (lock) => {
        await lockLessons(tx, due.workspaceId, [due.lessonId]);
        const row = await tx.lessonPlanRelease.findFirst({
          where: {
            workspaceId: due.workspaceId,
            id: due.id,
            status: "PENDING",
          },
          select: { attemptCount: true },
        });
        if (!row) return "SKIPPED";
        const attempt = row.attemptCount + 1;
        await tx.lessonPlanRelease.update({
          where: { id: due.id },
          data: {
            attemptCount: attempt,
            lastErrorCode: safeErrorCode(error),
            nextAttemptAt: new Date(
              lock.now.getTime() + programRetryDelayMinutes(attempt) * 60_000,
            ),
          },
        });
        if (attempt < PROGRAM_PUBLICATION_LIMITS.releaseAttemptsMax)
          return "RETRY";
        await failRelease(tx, due, requestId, "RETRY_EXHAUSTED", lock.now);
        await signalProgramPublication(tx, {
          workspaceId: due.workspaceId,
          classId: lesson.classId,
          memberVisible: true,
        });
        return "FAILED";
      });
    },
  );
}

/**
 * Một lượt quét (mỗi 60 giây). Đọc theo trang tới khi hết yêu cầu đến hạn, nên
 * worker dừng lâu vẫn bắt kịp; một yêu cầu lỗi không chặn yêu cầu khác.
 */
export async function runProgramReleases(
  requestId: string,
  hooks: ReleaseHooks = {},
) {
  const counts: Record<ReleaseOutcome, number> = {
    PUBLISHED: 0,
    CANCELLED: 0,
    WAITING: 0,
    FAILED: 0,
    RETRY: 0,
    SKIPPED: 0,
  };
  let cursor: { dueAt: Date; id: string } | null = null;
  for (;;) {
    const page: Awaited<ReturnType<typeof duePage>> = await duePage(
      requestId,
      cursor,
    );
    for (const due of page) {
      const started = Date.now();
      let outcome: ReleaseOutcome;
      let errorCode: string | undefined;
      try {
        outcome = await processRelease(due, requestId, hooks);
      } catch (error) {
        errorCode = safeErrorCode(error);
        // DB hỏng hẳn thì không ghi được lần thử: lượt sau quét lại từ đầu.
        outcome = await recordFailure(due, requestId, error).catch(
          () => "RETRY" as const,
        );
      }
      counts[outcome] += 1;
      hooks.onOutcome?.({
        workspaceId: due.workspaceId,
        lessonId: due.lessonId,
        releaseId: due.id,
        outcome,
        errorCode,
        lagMs: started - due.dueAt!.getTime(),
        elapsedMs: Date.now() - started,
      });
    }
    const last = page.at(-1);
    if (!last || page.length < PROGRAM_PUBLICATION_LIMITS.releaseScanSize)
      return counts;
    cursor = { dueAt: last.dueAt!, id: last.id };
  }
}
