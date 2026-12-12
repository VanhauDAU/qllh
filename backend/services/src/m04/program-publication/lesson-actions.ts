/**
 * Công bố nội dung buổi học: xem trước và thực hiện (ADR 0015, thiết kế mục 8.1,
 * luồng F02/F03/F06–F08). Một bộ xử lý cho cả một buổi lẫn hàng loạt 1–50 buổi.
 *
 * Hai bước dùng CHUNG `evaluate()`: bước xem trước không khóa, không ghi; bước
 * thực hiện khóa Workspace → Classroom → Lesson theo ID rồi đánh giá lại từ đầu.
 * Một buổi lỗi thì cả lô không ghi gì (D19).
 */
import {
  applyDstChoice,
  DomainError,
  lessonPublishBlock,
  M04_EVENTS,
  programActionUsesDraft,
  programExecuteSchema,
  programPreviewSchema,
  programPublicContent,
  programPublicIsEmpty,
  programReleaseDueAt,
  type M04ErrorCode,
  type ProgramAction,
  type ProgramBlockReason,
  type ProgramPreviewInput,
  type ProgramPublicContent,
  type ProgramReleaseInput,
  type ProgramReleaseTiming,
} from "@qllh/domain";
import { z } from "zod";
import {
  withIdempotency,
  type IdempotencyOptions,
} from "../../m01/idempotency";
import type { M02Actor } from "../../m02/shared";
import { lockClass, lockLessons } from "../../m03/schedule/common";
import { m03Error } from "../../m03/shared";
import {
  dbNow,
  m04Error,
  signalProgramPublication,
  teacherTransaction,
} from "../shared";
import {
  programContentHash,
  programExcerpt,
  publicContentSelect,
} from "./content";
import {
  assertPreviewFresh,
  assertPreviewMatches,
  issuePreviewToken,
} from "./preview-token";
import {
  auditProgram,
  createRelease,
  ensureRevision,
  finishRelease,
  loadPublicationStates,
  releaseAudit,
  stateKey,
  updatePublication,
  type PublicationState,
  type Tx,
} from "./store";

const idSchema = z.string().min(1).max(40);

type Draft = ProgramPublicContent & { version: number; updatedAt: Date | null };
type Target = PublicationState & {
  id: string;
  code: string;
  title: string | null;
  status: string;
  startsAt: Date;
  completedAt: Date | null;
  publishedAt: Date | null;
  version: number;
  draft: Draft;
};
type Item = ProgramPreviewInput["items"][number];

type Evaluation = {
  target: Target;
  item: Item;
  reasons: ProgramBlockReason[];
  /** Mốc sẽ áp (null = chờ buổi hoàn thành, hoặc thao tác không có mốc). */
  timing: ProgramReleaseTiming | null;
  dueAt: Date | null;
  /** Không có gì để đổi: hợp lệ nhưng không ghi. */
  unchanged: boolean;
  /** Nội dung thao tác sẽ dùng: bản soạn, bản đang hẹn hoặc bản đã công bố. */
  content: ProgramPublicContent | null;
  contentHash: string | null;
};

function parseBatch<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("PROGRAM_BATCH_INVALID", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  return parsed.data;
}

async function classFacts(tx: Tx, workspaceId: string, classId: string) {
  const klass = await tx.classroom.findFirst({
    where: { workspaceId, id: classId },
    select: { id: true, status: true, timezone: true },
  });
  if (!klass) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  return klass;
}

async function loadTargets(
  tx: Tx,
  workspaceId: string,
  classId: string,
  ids: readonly string[],
) {
  const [lessons, drafts, states] = await Promise.all([
    tx.lesson.findMany({
      where: { workspaceId, classId, id: { in: [...ids] } },
      select: {
        id: true,
        code: true,
        title: true,
        status: true,
        startsAt: true,
        completedAt: true,
        publishedAt: true,
        version: true,
      },
    }),
    tx.lessonPlan.findMany({
      where: { workspaceId, lessonId: { in: [...ids] } },
      select: {
        lessonId: true,
        version: true,
        updatedAt: true,
        ...publicContentSelect,
      },
    }),
    loadPublicationStates(tx, workspaceId, ids),
  ]);
  // Buổi lớp khác/workspace khác trả 404 chung, không nói buổi nào tồn tại.
  if (lessons.length !== ids.length) throw m03Error("LESSON_NOT_FOUND");
  const draftBy = new Map(drafts.map((row) => [row.lessonId, row]));
  return new Map<string, Target>(
    lessons.map((lesson) => {
      const draft = draftBy.get(lesson.id);
      return [
        lesson.id,
        {
          ...lesson,
          ...states.get(lesson.id)!,
          draft: draft ?? {
            title: "",
            objectives: "",
            content: "",
            preparation: "",
            studentNotes: "",
            version: 0,
            updatedAt: null,
          },
        },
      ];
    }),
  );
}

/** Đổi mốc giáo viên nhập thành mốc lưu trữ; giờ DST mập mờ phải được chọn. */
function readTiming(
  release: ProgramReleaseInput,
  timezone: string,
): ProgramReleaseTiming {
  if (release.mode === "BEFORE_START")
    return { mode: release.mode, offsetMinutes: release.offsetMinutes };
  if (release.mode !== "FIXED_TIME") return { mode: release.mode };
  const fixedAt = applyDstChoice(
    release.localDate,
    release.localTime,
    timezone,
    release.dstChoice,
  );
  if (!fixedAt)
    throw m03Error("DST_CHOICE_REQUIRED", {
      // Giờ lặp chấp nhận EARLIER, giờ thiếu thì không.
      kind: applyDstChoice(
        release.localDate,
        release.localTime,
        timezone,
        "EARLIER",
      )
        ? "OVERLAP"
        : "GAP",
    });
  return { mode: "FIXED_TIME", fixedAt };
}

function sameTiming(a: ProgramReleaseTiming, b: ProgramReleaseTiming) {
  return (
    a.mode === b.mode &&
    (a.offsetMinutes ?? null) === (b.offsetMinutes ?? null) &&
    (a.fixedAt?.getTime() ?? null) === (b.fixedAt?.getTime() ?? null)
  );
}

/** ON_COMPLETION khi buổi đã hoàn thành cũng là "mốc đã qua" (EX24). */
function timePassed(
  timing: ProgramReleaseTiming,
  dueAt: Date | null,
  now: Date,
) {
  if (timing.mode === "ON_COMPLETION") return dueAt !== null;
  return dueAt === null || dueAt.getTime() <= now.getTime();
}

function evaluate(
  target: Target,
  item: Item,
  input: { action: ProgramAction; replacePending: boolean },
  timing: ProgramReleaseTiming | null,
  classStatus: string,
  now: Date,
): Evaluation {
  const { action } = input;
  const { publication, pending, draft } = target;
  const reasons: ProgramBlockReason[] = [];
  const usesDraft = programActionUsesDraft(action);
  if (item.expectedPublicationVersion !== (publication?.version ?? 0))
    reasons.push("PUBLICATION_STALE");
  if (item.expectedLessonVersion !== target.version)
    reasons.push("LESSON_STALE");
  if (usesDraft && item.expectedDraftVersion !== draft.version)
    reasons.push("DRAFT_STALE");
  const block = lessonPublishBlock(classStatus, target);
  if (block) reasons.push(block);

  let applied: ProgramReleaseTiming | null = timing;
  let content: ProgramPublicContent | null = null;
  let contentHash: string | null = null;
  let unchanged = false;
  const visibility = publication?.visibility ?? "NEVER";
  if (usesDraft) {
    content = programPublicContent(draft);
    contentHash = programContentHash(content);
    if (programPublicIsEmpty(content)) reasons.push("EMPTY_PUBLIC_CONTENT");
  }
  switch (action) {
    case "PUBLISH_NOW":
      if (pending && !input.replacePending) reasons.push("PENDING_EXISTS");
      unchanged =
        !pending &&
        visibility === "VISIBLE" &&
        publication?.currentRevision?.contentHash === contentHash;
      break;
    case "SCHEDULE":
      if (pending && !input.replacePending) reasons.push("PENDING_EXISTS");
      break;
    case "RESCHEDULE":
      if (!pending) {
        reasons.push("NO_PENDING");
        break;
      }
      content = programPublicContent(pending.revision);
      contentHash = pending.revision.contentHash;
      unchanged = timing !== null && sameTiming(timing, pending);
      break;
    case "REPLACE_PENDING_CONTENT":
      if (!pending) {
        reasons.push("NO_PENDING");
        break;
      }
      applied = {
        mode: pending.mode,
        offsetMinutes: pending.offsetMinutes,
        fixedAt: pending.fixedAt,
      };
      unchanged = pending.revision.contentHash === contentHash;
      break;
    case "CANCEL_PENDING":
      if (!pending) reasons.push("NO_PENDING");
      break;
    case "HIDE":
      // Chưa từng công bố mà chỉ có lịch chờ thì dùng Hủy hẹn (F07).
      if (visibility === "NEVER") reasons.push("NO_PUBLICATION");
      unchanged = visibility === "HIDDEN" && !pending;
      break;
    case "SHOW_EXISTING":
      if (!publication?.currentRevision) {
        reasons.push("NO_PUBLICATION");
        break;
      }
      content = programPublicContent(publication.currentRevision);
      contentHash = publication.currentRevision.contentHash;
      unchanged = visibility === "VISIBLE";
      break;
  }
  const dueAt = applied ? programReleaseDueAt(applied, target) : null;
  if (applied && !unchanged && timePassed(applied, dueAt, now))
    reasons.push("TIME_PASSED");
  return {
    target,
    item,
    reasons,
    timing: applied,
    dueAt,
    unchanged: unchanged && reasons.length === 0,
    content,
    contentHash,
  };
}

/** Những gì token gắn với: đổi bất kỳ phần nào thì phải xem trước lại. */
function bindingOf(
  actor: M02Actor,
  workspaceId: string,
  classId: string,
  input: ProgramPreviewInput,
  evaluations: readonly Evaluation[],
) {
  return {
    kind: "LESSON",
    actorId: actor.id,
    workspaceId,
    classId,
    action: input.action,
    release: input.release ?? null,
    replacePending: input.replacePending,
    items: evaluations.map((row) => ({
      ...row.item,
      contentHash: row.contentHash,
      dueAt: row.dueAt,
      pendingId: row.target.pending?.id ?? null,
    })),
  };
}

function sortedItems(input: ProgramPreviewInput) {
  return [...input.items].sort((a, b) => (a.lessonId < b.lessonId ? -1 : 1));
}

function evaluateAll(
  targets: ReadonlyMap<string, Target>,
  input: ProgramPreviewInput,
  timing: ProgramReleaseTiming | null,
  classStatus: string,
  now: Date,
) {
  return sortedItems(input).map((item) =>
    evaluate(
      targets.get(item.lessonId)!,
      item,
      input,
      timing,
      classStatus,
      now,
    ),
  );
}

export async function previewProgramAction(
  actor: M02Actor,
  classId: string,
  raw: unknown,
) {
  const input = parseBatch(programPreviewSchema, raw);
  const id = idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const klass = await classFacts(tx, workspaceId, id);
      const targets = await loadTargets(
        tx,
        workspaceId,
        id,
        input.items.map((item) => item.lessonId),
      );
      const now = await dbNow(tx);
      const timing = input.release
        ? readTiming(input.release, klass.timezone)
        : null;
      const evaluations = evaluateAll(
        targets,
        input,
        timing,
        klass.status,
        now,
      );
      const eligible = evaluations.every((row) => row.reasons.length === 0);
      const single = evaluations.length === 1;
      const items = evaluations
        .map((row) => {
          const { target } = row;
          const visible = target.publication?.visibility === "VISIBLE";
          return {
            lessonId: target.id,
            code: target.code,
            title: target.title,
            startsAt: target.startsAt,
            eligible: row.reasons.length === 0,
            reasons: row.reasons,
            unchanged: row.unchanged,
            mode: row.timing?.mode ?? null,
            dueAt: row.dueAt,
            expectedDraftVersion: target.draft.version,
            expectedPublicationVersion: target.publication?.version ?? 0,
            expectedLessonVersion: target.version,
            draftSavedAt: target.draft.updatedAt,
            /** Học viên đang xem bản nào và bản đó có ở lại không. */
            currentPublishedAt: visible
              ? target.publication!.publishedAt
              : null,
            willKeepCurrentVisible: visible && input.action !== "HIDE",
            replacedPending:
              target.pending && input.action !== "SHOW_EXISTING"
                ? { mode: target.pending.mode, dueAt: target.pending.dueAt }
                : null,
            publicTitle: row.content?.title ?? null,
            excerpt: row.content ? programExcerpt(row.content) : null,
            // Hàng loạt chỉ trả trích đoạn; xem đủ từng buổi bằng GET giáo án.
            publicPreview: single ? row.content : null,
          };
        })
        .sort(
          (a, b) =>
            a.startsAt.getTime() - b.startsAt.getTime() ||
            (a.lessonId < b.lessonId ? -1 : 1),
        );
      return {
        action: input.action,
        eligible,
        serverNow: now,
        timezone: klass.timezone,
        items,
        ...(eligible
          ? issuePreviewToken(
              bindingOf(actor, workspaceId, id, input, evaluations),
              now,
            )
          : { previewToken: null, expiresAt: null }),
      };
    },
  );
}

const REASON_CODES: Record<ProgramBlockReason, M04ErrorCode> = {
  PUBLICATION_STALE: "PROGRAM_PUBLICATION_STALE",
  LESSON_STALE: "PROGRAM_LESSON_STALE",
  DRAFT_STALE: "LESSON_PLAN_STALE",
  CLASS_NOT_ACTIVE: "PROGRAM_NOT_PUBLISHABLE",
  LESSON_NOT_PUBLISHED: "PROGRAM_NOT_PUBLISHABLE",
  LESSON_CANCELLED: "PROGRAM_NOT_PUBLISHABLE",
  EMPTY_PUBLIC_CONTENT: "PROGRAM_EMPTY_PUBLIC_CONTENT",
  TIME_PASSED: "PROGRAM_RELEASE_TIME_PASSED",
  PENDING_EXISTS: "PROGRAM_PENDING_EXISTS",
  NO_PENDING: "PROGRAM_NO_PENDING",
  NO_PUBLICATION: "PROGRAM_NO_PUBLICATION",
};

/** Ném lỗi của buổi lỗi đầu tiên, kèm đủ danh sách để giao diện giữ lựa chọn. */
function assertEligible(evaluations: readonly Evaluation[]) {
  const failed = evaluations.filter((row) => row.reasons.length > 0);
  if (!failed.length) return;
  throw m04Error(REASON_CODES[failed[0]!.reasons[0]!], {
    items: failed.map((row) => ({
      lessonId: row.target.id,
      code: row.target.code,
      reasons: row.reasons,
      visibility: row.target.publication?.visibility ?? "NEVER",
      dueAt: row.dueAt?.toISOString() ?? null,
    })),
  });
}

async function apply(
  tx: Tx,
  row: Evaluation,
  input: ProgramPreviewInput,
  actor: M02Actor,
  workspaceId: string,
  now: Date,
) {
  const { target } = row;
  const { pending } = target;
  const lessonId = target.id;
  const base = { workspaceId, lessonId, actorId: actor.id };
  const drop = (
    status: "CANCELLED" | "SUPERSEDED",
    reasonCode:
      | "USER_CANCELLED"
      | "HIDDEN_BY_TEACHER"
      | "REPLACED_BY_PUBLISH"
      | "REPLACED_BY_SCHEDULE",
  ) =>
    pending
      ? finishRelease(tx, {
          workspaceId,
          releaseId: pending.id,
          status,
          reasonCode,
          now,
        })
      : Promise.resolve(false);
  const audit = (
    event: Parameters<typeof auditProgram>[1]["event"],
    version: number,
    after: Record<string, unknown>,
  ) =>
    auditProgram(tx, {
      actor,
      workspaceId,
      lessonId,
      event,
      after: { ...after, publicationVersion: version },
    });

  switch (input.action) {
    case "PUBLISH_NOW": {
      const revision = await ensureRevision(tx, {
        ...base,
        draft: target.draft,
        origin: "MANUAL",
      });
      await drop("SUPERSEDED", "REPLACED_BY_PUBLISH");
      const publication = await updatePublication(tx, {
        ...base,
        data: {
          visibility: "VISIBLE",
          currentRevisionId: revision.id,
          publishedAt: now,
          lastRevisionNo: revision.revisionNo,
        },
      });
      await audit(M04_EVENTS.programPublished, publication.version, {
        revisionId: revision.id,
        revisionNo: revision.revisionNo,
        replacedReleaseId: pending?.id ?? null,
      });
      return;
    }
    case "SCHEDULE":
    case "RESCHEDULE":
    case "REPLACE_PENDING_CONTENT": {
      // Đổi giờ giữ đúng bản đã chốt; hai thao tác kia chốt bản đang soạn.
      const revision =
        input.action === "RESCHEDULE"
          ? pending!.revision
          : await ensureRevision(tx, {
              ...base,
              draft: target.draft,
              origin: "SCHEDULED",
            });
      await drop("SUPERSEDED", "REPLACED_BY_SCHEDULE");
      const release = await createRelease(tx, {
        ...base,
        revisionId: revision.id,
        timing: row.timing!,
        dueAt: row.dueAt,
        now,
      });
      const publication = await updatePublication(tx, {
        ...base,
        data: {
          lastRevisionNo: Math.max(
            revision.revisionNo,
            target.publication?.lastRevisionNo ?? 0,
          ),
        },
      });
      await audit(
        input.action === "SCHEDULE"
          ? M04_EVENTS.programScheduled
          : input.action === "RESCHEDULE"
            ? M04_EVENTS.programRescheduled
            : M04_EVENTS.programPendingReplaced,
        publication.version,
        {
          releaseId: release.id,
          revisionId: revision.id,
          revisionNo: revision.revisionNo,
          mode: release.mode,
          offsetMinutes: release.offsetMinutes,
          dueAt: release.dueAt?.toISOString() ?? null,
          replacedReleaseId: pending?.id ?? null,
        },
      );
      return;
    }
    case "CANCEL_PENDING": {
      await drop("CANCELLED", "USER_CANCELLED");
      const publication = await updatePublication(tx, base);
      await audit(M04_EVENTS.programPendingCancelled, publication.version, {
        ...releaseAudit(pending!),
        reasonCode: "USER_CANCELLED",
      });
      return;
    }
    case "HIDE": {
      await drop("CANCELLED", "HIDDEN_BY_TEACHER");
      const publication = await updatePublication(tx, {
        ...base,
        data: { visibility: "HIDDEN" },
      });
      await audit(M04_EVENTS.programHidden, publication.version, {
        revisionId: publication.currentRevisionId,
        revisionNo: target.publication!.currentRevision!.revisionNo,
        cancelledReleaseId: pending?.id ?? null,
      });
      return;
    }
    case "SHOW_EXISTING": {
      const publication = await updatePublication(tx, {
        ...base,
        data: { visibility: "VISIBLE", publishedAt: now },
      });
      await audit(M04_EVENTS.programShown, publication.version, {
        revisionId: publication.currentRevisionId,
        revisionNo: target.publication!.currentRevision!.revisionNo,
      });
      return;
    }
  }
}

export async function runProgramAction(
  actor: M02Actor,
  classId: string,
  raw: unknown,
  options: IdempotencyOptions = {},
) {
  const { previewToken, ...input } = parseBatch(programExecuteSchema, raw);
  const id = idSchema.parse(classId);
  const ids = input.items.map((item) => item.lessonId);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m04.program.action",
      key: options.idempotencyKey,
      payload: { classId: id, ...input, items: sortedItems(input) },
    },
    (guard) =>
      teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
        guard(tx, () =>
          lockClass(tx, workspaceId, [id], async (lock) => {
            // Workspace có thể vừa bị khóa trong lúc chờ khóa hàng.
            if (lock.workspace.status !== "ACTIVE")
              throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
            assertPreviewFresh(previewToken, lock.now);
            await lockLessons(tx, workspaceId, ids);
            const klass = await classFacts(tx, workspaceId, id);
            const targets = await loadTargets(tx, workspaceId, id, ids);
            const timing = input.release
              ? readTiming(input.release, klass.timezone)
              : null;
            const evaluations = evaluateAll(
              targets,
              input,
              timing,
              klass.status,
              lock.now,
            );
            assertEligible(evaluations);
            assertPreviewMatches(
              previewToken,
              bindingOf(actor, workspaceId, id, input, evaluations),
            );
            const changed = evaluations.filter((row) => !row.unchanged);
            for (const row of changed)
              await apply(tx, row, input, actor, workspaceId, lock.now);
            const after = await loadPublicationStates(tx, workspaceId, ids);
            // Một tín hiệu cho cả lô; học viên chỉ nhận khi họ thấy khác đi.
            if (changed.length)
              await signalProgramPublication(tx, {
                workspaceId,
                classId: id,
                memberVisible: changed.some(
                  (row) =>
                    stateKey(row.target) !==
                    stateKey(after.get(row.target.id)!),
                ),
              });
            return {
              action: input.action,
              changed: changed.length,
              unchanged: evaluations.length - changed.length,
              items: evaluations.map((row) => {
                const state = after.get(row.target.id)!;
                return {
                  lessonId: row.target.id,
                  code: row.target.code,
                  unchanged: row.unchanged,
                  visibility: state.publication?.visibility ?? "NEVER",
                  publicationVersion: state.publication?.version ?? 0,
                  publishedAt: state.publication?.publishedAt ?? null,
                  revisionNo:
                    state.publication?.currentRevision?.revisionNo ?? null,
                  pending: state.pending
                    ? {
                        mode: state.pending.mode,
                        dueAt: state.pending.dueAt,
                        revisionNo: state.pending.revision.revisionNo,
                      }
                    : null,
                };
              }),
            };
          }),
        ),
      ),
  );
}
