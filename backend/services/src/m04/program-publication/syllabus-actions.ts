/**
 * Công bố tổng quan lớp (D16, F10): cùng cách làm với buổi học nhưng không có
 * lịch hẹn. Khóa theo hàng Classroom, là hàng mà tự lưu tổng quan cũng khóa.
 */
import {
  classPublishes,
  DomainError,
  M04_EVENTS,
  normalizePublicText,
  syllabusExecuteSchema,
  syllabusPreviewSchema,
  type M04ErrorCode,
  type M04Event,
  type ProgramBlockReason,
  type SyllabusPreviewInput,
} from "@qllh/domain";
import { z } from "zod";
import {
  withIdempotency,
  type IdempotencyOptions,
} from "../../m01/idempotency";
import { writeAudit } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import { lockClass } from "../../m03/schedule/common";
import {
  dbNow,
  m04Error,
  signalProgramPublication,
  teacherTransaction,
} from "../shared";
import { syllabusContentHash } from "./content";
import {
  assertPreviewFresh,
  assertPreviewMatches,
  issuePreviewToken,
} from "./preview-token";
import type { Tx } from "./store";

const idSchema = z.string().min(1).max(40);

const revisionSelect = {
  id: true,
  revisionNo: true,
  overview: true,
  contentHash: true,
} as const;

async function loadSyllabus(tx: Tx, workspaceId: string, classId: string) {
  const klass = await tx.classroom.findFirst({
    where: { workspaceId, id: classId },
    select: { id: true, status: true, version: true },
  });
  if (!klass) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  const [draft, publication] = await Promise.all([
    tx.classSyllabus.findFirst({ where: { workspaceId, classId } }),
    tx.classSyllabusPublication.findFirst({
      where: { workspaceId, classId },
      include: { currentRevision: { select: revisionSelect } },
    }),
  ]);
  return { klass, draft, publication };
}
type SyllabusFacts = Awaited<ReturnType<typeof loadSyllabus>>;

type SyllabusReason = Extract<
  ProgramBlockReason,
  | "CLASS_NOT_ACTIVE"
  | "EMPTY_PUBLIC_CONTENT"
  | "NO_PUBLICATION"
  | "DRAFT_STALE"
  | "PUBLICATION_STALE"
  | "LESSON_STALE"
>;

function evaluate(facts: SyllabusFacts, input: SyllabusPreviewInput) {
  const { klass, draft, publication } = facts;
  const reasons: SyllabusReason[] = [];
  if (input.expectedPublicationVersion !== (publication?.version ?? 0))
    reasons.push("PUBLICATION_STALE");
  if (input.expectedClassVersion !== klass.version)
    reasons.push("LESSON_STALE");
  if (
    input.action === "PUBLISH_NOW" &&
    input.expectedSyllabusVersion !== (draft?.version ?? 0)
  )
    reasons.push("DRAFT_STALE");
  if (!classPublishes(klass.status)) reasons.push("CLASS_NOT_ACTIVE");
  const visibility = publication?.visibility ?? "NEVER";
  let overview: string | null = null;
  let unchanged = false;
  if (input.action === "PUBLISH_NOW") {
    overview = normalizePublicText(draft?.overview ?? "");
    if (!overview) reasons.push("EMPTY_PUBLIC_CONTENT");
    unchanged =
      visibility === "VISIBLE" &&
      publication?.currentRevision?.contentHash ===
        syllabusContentHash(overview);
  } else {
    if (!publication?.currentRevision) reasons.push("NO_PUBLICATION");
    if (input.action === "SHOW_EXISTING") {
      overview = publication?.currentRevision?.overview ?? null;
      unchanged = visibility === "VISIBLE";
    } else unchanged = visibility === "HIDDEN";
  }
  return {
    reasons,
    overview,
    contentHash: overview === null ? null : syllabusContentHash(overview),
    unchanged: unchanged && reasons.length === 0,
  };
}

function bindingOf(
  actor: M02Actor,
  workspaceId: string,
  classId: string,
  input: SyllabusPreviewInput,
  contentHash: string | null,
) {
  return {
    kind: "SYLLABUS",
    actorId: actor.id,
    workspaceId,
    classId,
    ...input,
    contentHash,
  };
}

function parse<T>(schema: z.ZodType<T>, raw: unknown): T {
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

export async function previewSyllabusAction(
  actor: M02Actor,
  classId: string,
  raw: unknown,
) {
  const input = parse(syllabusPreviewSchema, raw);
  const id = idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const facts = await loadSyllabus(tx, workspaceId, id);
      const result = evaluate(facts, input);
      const now = await dbNow(tx);
      const eligible = result.reasons.length === 0;
      return {
        action: input.action,
        eligible,
        reasons: result.reasons,
        unchanged: result.unchanged,
        serverNow: now,
        overview: result.overview,
        draftSavedAt: facts.draft?.updatedAt ?? null,
        currentPublishedAt:
          facts.publication?.visibility === "VISIBLE"
            ? facts.publication.publishedAt
            : null,
        ...(eligible
          ? issuePreviewToken(
              bindingOf(actor, workspaceId, id, input, result.contentHash),
              now,
            )
          : { previewToken: null, expiresAt: null }),
      };
    },
  );
}

const REASON_CODES: Record<SyllabusReason, M04ErrorCode> = {
  PUBLICATION_STALE: "PROGRAM_PUBLICATION_STALE",
  LESSON_STALE: "PROGRAM_LESSON_STALE",
  DRAFT_STALE: "SYLLABUS_STALE",
  CLASS_NOT_ACTIVE: "PROGRAM_NOT_PUBLISHABLE",
  EMPTY_PUBLIC_CONTENT: "PROGRAM_EMPTY_PUBLIC_CONTENT",
  NO_PUBLICATION: "PROGRAM_NO_PUBLICATION",
};

const EVENTS: Record<SyllabusPreviewInput["action"], M04Event> = {
  PUBLISH_NOW: M04_EVENTS.syllabusPublished,
  HIDE: M04_EVENTS.syllabusHidden,
  SHOW_EXISTING: M04_EVENTS.syllabusShown,
};

export async function runSyllabusAction(
  actor: M02Actor,
  classId: string,
  raw: unknown,
  options: IdempotencyOptions = {},
) {
  const { previewToken, ...input } = parse(syllabusExecuteSchema, raw);
  const id = idSchema.parse(classId);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m04.syllabus.action",
      key: options.idempotencyKey,
      payload: { classId: id, ...input },
    },
    (guard) =>
      teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
        guard(tx, () =>
          lockClass(tx, workspaceId, [id], async (lock) => {
            if (lock.workspace.status !== "ACTIVE")
              throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
            assertPreviewFresh(previewToken, lock.now);
            const facts = await loadSyllabus(tx, workspaceId, id);
            const result = evaluate(facts, input);
            if (result.reasons.length)
              throw m04Error(REASON_CODES[result.reasons[0]!], {
                reasons: result.reasons,
                visibility: facts.publication?.visibility ?? "NEVER",
              });
            assertPreviewMatches(
              previewToken,
              bindingOf(actor, workspaceId, id, input, result.contentHash),
            );
            if (!result.unchanged)
              await apply(
                tx,
                actor,
                workspaceId,
                id,
                facts,
                input,
                result,
                lock.now,
              );
            const after = await tx.classSyllabusPublication.findFirst({
              where: { workspaceId, classId: id },
              include: { currentRevision: { select: revisionSelect } },
            });
            return {
              action: input.action,
              unchanged: result.unchanged,
              visibility: after?.visibility ?? "NEVER",
              publicationVersion: after?.version ?? 0,
              publishedAt: after?.publishedAt ?? null,
              revisionNo: after?.currentRevision?.revisionNo ?? null,
            };
          }),
        ),
      ),
  );
}

async function apply(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
  classId: string,
  facts: SyllabusFacts,
  input: SyllabusPreviewInput,
  result: ReturnType<typeof evaluate>,
  now: Date,
) {
  let revision = facts.publication?.currentRevision ?? null;
  // Nội dung trùng bản hiện hành (đang ẩn) thì hiện lại bản đó, không tạo trùng.
  if (
    input.action === "PUBLISH_NOW" &&
    revision?.contentHash !== result.contentHash
  )
    revision = await tx.classSyllabusPublicRevision.create({
      data: {
        workspaceId,
        classId,
        revisionNo: (facts.publication?.lastRevisionNo ?? 0) + 1,
        sourceDraftVersion: facts.draft!.version,
        overview: result.overview!,
        contentHash: result.contentHash!,
        origin: "MANUAL",
        createdById: actor.id,
      },
      select: revisionSelect,
    });
  const data = {
    updatedById: actor.id,
    ...(input.action === "HIDE"
      ? { visibility: "HIDDEN" as const }
      : {
          visibility: "VISIBLE" as const,
          currentRevisionId: revision!.id,
          publishedAt: now,
          lastRevisionNo: Math.max(
            revision!.revisionNo,
            facts.publication?.lastRevisionNo ?? 0,
          ),
        }),
  };
  // Đang giữ khóa hàng Classroom; không upsert vì lý do ở `updatePublication`.
  const publication = facts.publication
    ? await tx.classSyllabusPublication.update({
        where: { classId },
        data: { ...data, version: { increment: 1 } },
      })
    : await tx.classSyllabusPublication.create({
        data: { workspaceId, classId, version: 1, ...data },
      });
  await writeAudit(tx, {
    actorId: actor.id,
    action: EVENTS[input.action],
    targetType: "ClassSyllabusPublication",
    targetId: classId,
    workspaceId,
    after: {
      revisionId: revision!.id,
      revisionNo: revision!.revisionNo,
      publicationVersion: publication.version,
    },
    requestId: actor.requestId,
  });
  await signalProgramPublication(tx, {
    workspaceId,
    classId,
    memberVisible: true,
  });
}
