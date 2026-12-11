/** Nhật ký buổi học M04. Mọi lệnh ghi chạy trong transaction tenant. */
import { systemTransaction, type Prisma } from "@qllh/database";
import {
  EMPTY_JOURNAL_DOC,
  type JournalDoc,
  type JournalDraft,
  type M04Event,
  journalCreateSchema,
  journalDraftCommandSchema,
  journalIdSchema,
  journalNoteSchema,
  journalPublishSchema,
  journalScheduleSchema,
  journalUnpublishSchema,
} from "@qllh/domain";
import { z } from "zod";
import {
  withIdempotency,
  createId,
  writeAudit,
  writeOutbox,
  type IdempotencyOptions,
  type M01Actor,
} from "../../m01/shared";
import { registerLessonHook } from "../../m03/shared/lesson-hooks";
import { registerCompletionEffect } from "../../m02/shared/completion";
import {
  assertPublishableContent,
  assertVersionsReady,
  collectImageIds,
  dbNow,
  ensureClassShares,
  extractSearchText,
  listUnsharedVersions,
  m04Error,
  M04_EVENTS,
  m04SystemWorkspaceTransaction,
  mapM04TriggerViolation,
  mapM04UniqueViolation,
  measureLimits,
  memberJournalById,
  memberAccess,
  memberJournals,
  nextJournalCode,
  normalizeJournalContent,
  parseJournalDraft,
  recordCompletionMaterial,
  registerPurposeGuard,
  memberDocumentByShare,
  revisionToDraft,
  studentReadTransaction,
  syncRevisionImages,
  teacherTransaction,
  workspaceIsActive,
} from "../shared";
import { registerObjectHooks } from "../storage/hooks";
import { serveMemberObject, type ServeMode } from "../storage/serve";
import { reserveBytes, settleBytes } from "../storage/quota";
import {
  copyObject,
  deleteObject,
  uploadKey,
  verifiedKey,
} from "../storage/s3";

type Tx = Prisma.TransactionClient;
const json = (value: unknown) => value as Prisma.InputJsonValue;
const emptyDraft: JournalDraft = {
  title: "",
  summary: null,
  objectives: null,
  body: EMPTY_JOURNAL_DOC,
  keyPoints: null,
  review: null,
  vocabulary: [],
  grammar: [],
};

function replaceJournalImageIds(
  body: JournalDoc,
  ids: Map<string, string>,
): JournalDoc {
  const replace = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(replace);
    if (!value || typeof value !== "object") return value;
    const node = value as Record<string, unknown>;
    const attrs = node.attrs as Record<string, unknown> | undefined;
    return {
      ...node,
      ...(node.type === "image" && attrs && typeof attrs.imageId === "string"
        ? {
            attrs: {
              ...attrs,
              imageId: ids.get(attrs.imageId) ?? attrs.imageId,
            },
          }
        : {}),
      ...(Array.isArray(node.content)
        ? { content: node.content.map(replace) }
        : {}),
    };
  };
  return replace(body) as JournalDoc;
}

function parseDraft(raw: unknown) {
  const parsed = parseJournalDraft(raw);
  if (!parsed.ok)
    throw m04Error("JOURNAL_CONTENT_INVALID", { issues: parsed.error.issues });
  if (parsed.issues.length)
    throw m04Error("JOURNAL_LIMIT", { issues: parsed.issues });
  return parsed;
}

async function event(
  tx: Tx,
  actor: M01Actor,
  workspaceId: string,
  journalId: string,
  type: M04Event,
  version: number,
  payload: Record<string, unknown> = {},
  dedupeEntityId = journalId,
) {
  await writeAudit(tx, {
    actorId: actor.id,
    action: type,
    targetType: "Journal",
    targetId: journalId,
    workspaceId,
    after: { version },
    requestId: actor.requestId,
  });
  await writeOutbox(tx, {
    type,
    dedupeKey: `${type}:${dedupeEntityId}:${version}`,
    payload: { workspaceId, journalId, ...payload },
  });
}

async function lockedJournal(tx: Tx, workspaceId: string, journalId: string) {
  await tx.$queryRaw`SELECT id FROM "Journal" WHERE id = ${journalId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
  const row = await tx.journal.findFirst({
    where: { id: journalId, workspaceId },
    include: {
      lesson: {
        select: { status: true, startsAt: true, code: true, classId: true },
      },
      classroom: { select: { status: true, name: true } },
      draftRevision: { include: { attachments: true } },
      publishedRevision: { include: { attachments: true } },
      privateNote: true,
    },
  });
  if (!row) throw m04Error("JOURNAL_NOT_FOUND");
  return row;
}

export async function createJournal(
  actor: M01Actor,
  lessonId: string,
  raw: unknown = {},
  options?: IdempotencyOptions,
) {
  journalIdSchema.parse(lessonId);
  const input = journalCreateSchema.parse(raw);
  const copiedObjectKeys: string[] = [];
  try {
    return await withIdempotency(
      {
        actorId: actor.id,
        operation: "m04.journal.create",
        key: options?.idempotencyKey,
        payload: { lessonId, input },
      },
      (guard) =>
        teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
          guard(tx, async () => {
            const lesson = await tx.lesson.findFirst({
              where: { workspaceId, id: lessonId },
              include: { classroom: { select: { status: true } } },
            });
            if (!lesson) throw m04Error("JOURNAL_NOT_FOUND");
            if (
              lesson.status === "CANCELLED" ||
              !["DRAFT", "ACTIVE"].includes(lesson.classroom.status)
            )
              throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
                reasons: ["LESSON_OR_CLASS_CLOSED"],
              });
            if (
              await tx.journal.findFirst({ where: { workspaceId, lessonId } })
            )
              throw m04Error("JOURNAL_EXISTS");
            let content = emptyDraft;
            let copiedAttachments: Array<{
              kind: "DOCUMENT" | "VOCAB_AUDIO";
              versionId: string;
              caption: string | null;
              position: number;
              vocabKey: string | null;
            }> = [];
            let sourceImages: Prisma.JournalImageGetPayload<{
              include: { asset: true };
            }>[] = [];
            if (input.templateId) {
              const template = await tx.journalTemplate.findFirst({
                where: { id: input.templateId, workspaceId },
              });
              if (!template) throw m04Error("TEMPLATE_NOT_FOUND");
              content = parseDraft(template.content).draft;
            }
            if (input.sourceJournalId) {
              const source = await tx.journal.findFirst({
                where: { id: input.sourceJournalId, workspaceId },
                include: {
                  publishedRevision: { include: { attachments: true } },
                  draftRevision: { include: { attachments: true } },
                },
              });
              const revision =
                source?.publishedRevision ?? source?.draftRevision;
              if (!source || !revision) throw m04Error("JOURNAL_NOT_FOUND");
              content = revisionToDraft(revision);
              const imageIds = collectImageIds(content.body);
              if (imageIds.length) {
                sourceImages = await tx.journalImage.findMany({
                  where: {
                    workspaceId,
                    journalId: source.id,
                    id: { in: imageIds },
                  },
                  include: { asset: true },
                });
                if (
                  sourceImages.length !== imageIds.length ||
                  sourceImages.some(
                    (image) =>
                      !["READY", "ORPHANED"].includes(image.asset.status) ||
                      !image.asset.derivedObjectKey ||
                      !image.asset.bytes ||
                      !image.asset.detectedMime,
                  )
                )
                  throw m04Error("OBJECT_NOT_READY", { imageIds });
                await reserveBytes(
                  tx,
                  workspaceId,
                  sourceImages.reduce(
                    (sum, image) => sum + (image.asset.bytes ?? 0n),
                    0n,
                  ),
                );
              }
              copiedAttachments = revision.attachments.map((item) => ({
                kind: item.kind,
                versionId: item.versionId,
                caption: item.caption,
                position: item.position,
                vocabKey: item.vocabKey,
              }));
              await assertVersionsReady(
                { tx, workspaceId },
                copiedAttachments.map((item) => item.versionId),
              );
            }
            const code = await nextJournalCode(tx, workspaceId, lesson.classId);
            const row = await tx.journal.create({
              data: {
                workspaceId,
                lessonId,
                classId: lesson.classId,
                code,
                createdById: actor.id,
              },
            });
            if (sourceImages.length) {
              const mapped = new Map<string, string>();
              const now = await dbNow(tx);
              for (const image of sourceImages) {
                const source = image.asset;
                const assetId = createId();
                const target = verifiedKey(workspaceId, assetId);
                await copyObject(
                  source.derivedObjectKey!,
                  target,
                  source.detectedMime!,
                );
                copiedObjectKeys.push(target);
                await tx.mediaAsset.create({
                  data: {
                    id: assetId,
                    workspaceId,
                    purpose: "JOURNAL_IMAGE",
                    status: "READY",
                    objectKey: uploadKey(workspaceId, assetId),
                    derivedObjectKey: target,
                    originalName: source.originalName,
                    extension: source.extension,
                    declaredMime: source.declaredMime,
                    detectedMime: source.detectedMime,
                    expectedBytes: source.bytes,
                    bytes: source.bytes,
                    checksumSha256: source.checksumSha256,
                    width: source.width,
                    height: source.height,
                    scanResult: source.scanResult,
                    formatGroup: source.formatGroup,
                    readyAt: now,
                    createdById: actor.id,
                  },
                });
                await tx.uploadReservation.create({
                  data: {
                    workspaceId,
                    assetId,
                    bytes: source.bytes!,
                    expiresAt: new Date(now.getTime() + 3_600_000),
                  },
                });
                await settleBytes(tx, {
                  workspaceId,
                  assetId,
                  purpose: "JOURNAL_IMAGE",
                  bytes: source.bytes!,
                });
                const copied = await tx.journalImage.create({
                  data: {
                    workspaceId,
                    journalId: row.id,
                    assetId,
                    createdById: actor.id,
                    altText: image.altText,
                    caption: image.caption,
                  },
                });
                mapped.set(image.id, copied.id);
              }
              content = {
                ...content,
                body: replaceJournalImageIds(content.body, mapped),
              };
            }
            const revision = await tx.journalRevision.create({
              data: {
                workspaceId,
                journalId: row.id,
                number: 1,
                createdById: actor.id,
                title: content.title,
                summary: content.summary,
                objectives: content.objectives,
                body: json(content.body),
                keyPoints: content.keyPoints,
                review: content.review,
                vocabulary: json(content.vocabulary),
                grammar: json(content.grammar),
                searchText: extractSearchText(content),
              },
            });
            if (sourceImages.length)
              await syncRevisionImages(tx, {
                workspaceId,
                journalId: row.id,
                revisionId: revision.id,
                body: content.body,
              });
            await tx.journal.update({
              where: { id: row.id },
              data: { draftRevisionId: revision.id },
            });
            if (copiedAttachments.length)
              await tx.journalAttachment.createMany({
                data: copiedAttachments.map((item) => ({
                  workspaceId,
                  revisionId: revision.id,
                  ...item,
                })),
              });
            await event(
              tx,
              actor,
              workspaceId,
              row.id,
              M04_EVENTS.journalCreated,
              0,
              { classId: lesson.classId, lessonId },
            );
            if (input.sourceJournalId)
              await event(
                tx,
                actor,
                workspaceId,
                row.id,
                M04_EVENTS.journalCopied,
                0,
                {
                  sourceJournalId: input.sourceJournalId,
                  classId: lesson.classId,
                  lessonId,
                },
              );
            return { id: row.id, code, version: row.version };
          }),
        ),
    );
  } catch (error) {
    await Promise.all(
      copiedObjectKeys.map((key) => deleteObject(key).catch(() => undefined)),
    );
    throw mapM04UniqueViolation(error) ?? error;
  }
}

/** Số buổi đã diễn ra tối đa trong danh sách Nhật ký (mới nhất trước). */
const JOURNAL_LIST_STARTED = 200;
/** Số buổi sắp tới tối đa (gần nhất trước) — đủ để chuẩn bị trước vài tuần. */
const JOURNAL_LIST_UPCOMING = 30;

export async function listJournals(actor: M01Actor, raw: unknown = {}) {
  const filter = z
    .object({
      classId: z.string().optional(),
      lessonId: z.string().optional(),
      q: z.string().optional(),
      status: z.enum(["DRAFT", "PUBLISHED", "UNPUBLISHED"]).optional(),
    })
    .parse(raw);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const q = filter.q?.trim();
      const contains = (value: string) => ({
        contains: value,
        mode: "insensitive" as const,
      });
      // Lọc trong SQL để giới hạn dòng áp lên kết quả đã lọc, không phải
      // 200 buổi bất kỳ rồi mới lọc (nhật ký cũ sẽ không bao giờ tìm thấy).
      const where = {
        workspaceId,
        ...(filter.classId ? { classId: filter.classId } : {}),
        ...(filter.lessonId ? { id: filter.lessonId } : {}),
        ...(filter.status
          ? { journal: { is: { status: filter.status } } }
          : {}),
        ...(q
          ? {
              OR: [
                { code: contains(q) },
                { classroom: { name: contains(q) } },
                { journal: { is: { draftRevision: { title: contains(q) } } } },
                {
                  journal: {
                    is: { publishedRevision: { title: contains(q) } },
                  },
                },
              ],
            }
          : {}),
      } satisfies Prisma.LessonWhereInput;
      const select = {
        id: true,
        code: true,
        startsAt: true,
        timezone: true,
        status: true,
        classroom: { select: { id: true, name: true, code: true } },
        journal: {
          select: {
            id: true,
            code: true,
            status: true,
            version: true,
            scheduledPublishAt: true,
            draftRevision: { select: { title: true } },
            publishedRevision: { select: { title: true } },
            privateNote: { select: { objectiveStatus: true } },
          },
        },
      } satisfies Prisma.LessonSelect;
      // Buổi đã diễn ra (cần viết nhật ký) và buổi sắp tới lấy riêng: lớp
      // liên tục sinh trước 8 tuần, nếu lấy chung thì buổi tương lai chiếm
      // hết chỗ và buổi đã dạy còn thiếu nhật ký bị đẩy khỏi danh sách.
      const [started, upcoming] = await Promise.all([
        tx.lesson.findMany({
          where: { ...where, startsAt: { lte: now } },
          orderBy: { startsAt: "desc" },
          take: JOURNAL_LIST_STARTED,
          select,
        }),
        tx.lesson.findMany({
          where: { ...where, startsAt: { gt: now } },
          orderBy: { startsAt: "asc" },
          take: JOURNAL_LIST_UPCOMING,
          select,
        }),
      ]);
      return [...upcoming.reverse(), ...started];
    },
  );
}

export async function getJournal(actor: M01Actor, journalId: string) {
  journalIdSchema.parse(journalId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.journal.findFirst({
        where: { id: journalId, workspaceId },
        include: {
          lesson: {
            select: {
              code: true,
              startsAt: true,
              status: true,
              timezone: true,
            },
          },
          classroom: { select: { name: true, status: true } },
          draftRevision: {
            include: {
              attachments: {
                include: {
                  docVersion: {
                    select: {
                      assetId: true,
                      bytes: true,
                      document: { select: { name: true } },
                      asset: { select: { status: true, formatGroup: true } },
                    },
                  },
                  share: { select: { id: true } },
                },
              },
            },
          },
          publishedRevision: {
            include: {
              attachments: {
                include: {
                  docVersion: {
                    select: {
                      assetId: true,
                      bytes: true,
                      document: { select: { name: true } },
                      asset: { select: { status: true, formatGroup: true } },
                    },
                  },
                  share: { select: { id: true } },
                },
              },
            },
          },
          images: { select: { id: true, assetId: true } },
          privateNote: true,
        },
      });
      if (!row) throw m04Error("JOURNAL_NOT_FOUND");
      const safeRevision = (revision: typeof row.draftRevision) =>
        revision && {
          ...revision,
          attachments: revision.attachments.map((item) => ({
            ...item,
            docVersion: {
              ...item.docVersion,
              bytes:
                item.docVersion.bytes === null
                  ? null
                  : Number(item.docVersion.bytes),
            },
          })),
        };
      const unsharedVersionIds = row.draftRevision
        ? await listUnsharedVersions(
            { tx, workspaceId },
            row.classId,
            row.draftRevision.attachments.map((item) => item.versionId),
          )
        : [];
      return {
        ...row,
        unsharedVersionIds,
        draftRevision: safeRevision(row.draftRevision),
        publishedRevision: safeRevision(row.publishedRevision),
      };
    },
  );
}

export async function saveJournalDraft(
  actor: M01Actor,
  journalId: string,
  raw: unknown,
) {
  journalIdSchema.parse(journalId);
  const input = journalDraftCommandSchema.parse(raw);
  const parsed = parseDraft(input.draft);
  const vocabKeys = new Set(parsed.draft.vocabulary.map((item) => item.key));
  const audioKeys = input.attachments
    .filter((item) => item.kind === "VOCAB_AUDIO")
    .map((item) => item.vocabKey);
  if (
    input.attachments.some((item) =>
      item.kind === "VOCAB_AUDIO"
        ? !item.vocabKey || !vocabKeys.has(item.vocabKey)
        : Boolean(item.vocabKey),
    ) ||
    new Set(audioKeys).size !== audioKeys.length
  )
    throw m04Error("JOURNAL_CONTENT_INVALID", { reason: "VOCAB_AUDIO_LINK" });
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(tx, workspaceId, journalId);
      if (!row.draftRevision) throw m04Error("JOURNAL_ALREADY_PUBLISHED");
      if (row.draftRevision.version !== input.expectedVersion)
        throw m04Error("JOURNAL_DRAFT_STALE", {
          updatedAt: row.draftRevision.updatedAt,
        });
      if (row.classroom.status === "COMPLETED") {
        const previous = new Set(
          row.publishedRevision?.attachments.map((item) => item.versionId),
        );
        if (
          !input.correctionReason ||
          input.attachments.some((item) => !previous.has(item.versionId))
        )
          throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
            reasons: ["CORRECTION_REASON_OR_ATTACHMENTS"],
          });
      }
      const measured = measureLimits(parsed.draft);
      const imageIds = measured.images;
      const assets = await tx.journalImage.findMany({
        where: { workspaceId, journalId, id: { in: imageIds } },
        select: { id: true },
      });
      if (assets.length !== imageIds.length)
        throw m04Error("JOURNAL_CONTENT_INVALID", {
          reason: "IMAGE_NOT_IN_JOURNAL",
        });
      const data = {
        title: parsed.draft.title,
        summary: parsed.draft.summary,
        objectives: parsed.draft.objectives,
        body: json(parsed.draft.body),
        keyPoints: parsed.draft.keyPoints,
        review: parsed.draft.review,
        vocabulary: json(parsed.draft.vocabulary),
        grammar: json(parsed.draft.grammar),
        searchText: extractSearchText(parsed.draft),
        correctionReason: input.correctionReason,
      };
      const updated = input.forkDraft
        ? await tx.journalRevision.create({
            data: {
              ...data,
              workspaceId,
              journalId,
              number:
                ((
                  await tx.journalRevision.aggregate({
                    where: { workspaceId, journalId },
                    _max: { number: true },
                  })
                )._max.number ?? 0) + 1,
              createdById: actor.id,
            },
          })
        : await tx.journalRevision.update({
            where: { id: row.draftRevision.id },
            data: { ...data, version: { increment: 1 } },
          });
      if (input.forkDraft)
        await tx.journal.update({
          where: { id: journalId },
          data: {
            draftRevisionId: updated.id,
            version: { increment: 1 },
          },
        });
      else
        await tx.journalAttachment.deleteMany({
          where: { workspaceId, revisionId: updated.id },
        });
      if (input.attachments.length)
        await tx.journalAttachment.createMany({
          data: input.attachments.map((item) => ({
            workspaceId,
            revisionId: updated.id,
            kind: item.kind,
            versionId: item.versionId,
            caption: item.caption,
            position: item.position,
            vocabKey: item.vocabKey,
          })),
        });
      await syncRevisionImages(tx, {
        workspaceId,
        journalId,
        revisionId: updated.id,
        body: parsed.draft.body,
      });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalDraftSaved,
        updated.version,
        {},
        updated.id,
      );
      return {
        version: updated.version,
        updatedAt: updated.updatedAt,
        removed: parsed.removed,
      };
    },
  );
}

/** Mở bản sửa riêng, giữ bản đã đăng để học viên đọc cho tới lần đăng kế tiếp. */
export async function startJournalEdit(
  actor: M01Actor,
  journalId: string,
  expectedVersion: number,
  sourceRevisionId?: string,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(
        tx,
        workspaceId,
        journalIdSchema.parse(journalId),
      );
      if (row.version !== expectedVersion) throw m04Error("STALE_VERSION");
      if (row.draftRevision) {
        if (sourceRevisionId)
          throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
            reasons: ["DRAFT_EXISTS"],
          });
        return { id: row.draftRevision.id, version: row.version };
      }
      const source = sourceRevisionId
        ? await tx.journalRevision.findFirst({
            where: { id: sourceRevisionId, workspaceId, journalId },
            include: { attachments: true },
          })
        : row.publishedRevision;
      if (!source) throw m04Error("JOURNAL_NOT_FOUND");
      const number =
        (
          await tx.journalRevision.aggregate({
            where: { workspaceId, journalId },
            _max: { number: true },
          })
        )._max.number! + 1;
      const revision = await tx.journalRevision.create({
        data: {
          workspaceId,
          journalId,
          number,
          createdById: actor.id,
          title: source.title,
          summary: source.summary,
          objectives: source.objectives,
          body: json(source.body),
          keyPoints: source.keyPoints,
          review: source.review,
          vocabulary: json(source.vocabulary),
          grammar: json(source.grammar),
          searchText: source.searchText,
        },
      });
      if (source.attachments.length)
        await tx.journalAttachment.createMany({
          data: source.attachments.map((item) => ({
            workspaceId,
            revisionId: revision.id,
            kind: item.kind,
            versionId: item.versionId,
            caption: item.caption,
            position: item.position,
            vocabKey: item.vocabKey,
          })),
        });
      await syncRevisionImages(tx, {
        workspaceId,
        journalId,
        revisionId: revision.id,
        body: revisionToDraft(source).body,
      });
      const updated = await tx.journal.update({
        where: { id: journalId },
        data: {
          draftRevisionId: revision.id,
          version: { increment: 1 },
        },
      });
      if (sourceRevisionId)
        await event(
          tx,
          actor,
          workspaceId,
          journalId,
          M04_EVENTS.journalRevisionRestored,
          updated.version,
          { revisionId: sourceRevisionId },
        );
      return { id: revision.id, version: updated.version };
    },
  );
}

export async function getJournalRevisions(actor: M01Actor, journalId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const exists = await tx.journal.findFirst({
        where: { id: journalIdSchema.parse(journalId), workspaceId },
      });
      if (!exists) throw m04Error("JOURNAL_NOT_FOUND");
      return tx.journalRevision.findMany({
        where: { workspaceId, journalId, publishedAt: { not: null } },
        orderBy: { number: "desc" },
        select: {
          id: true,
          number: true,
          title: true,
          changeNote: true,
          publishedAt: true,
          publishedById: true,
        },
      });
    },
  );
}

export async function saveJournalPrivateNote(
  actor: M01Actor,
  journalId: string,
  raw: unknown,
) {
  const input = journalNoteSchema.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(
        tx,
        workspaceId,
        journalIdSchema.parse(journalId),
      );
      const currentVersion = row.privateNote?.version ?? 0;
      if (currentVersion !== input.expectedVersion)
        throw m04Error("STALE_VERSION");
      const data = {
        evaluation: input.evaluation,
        uncovered: input.uncovered,
        difficulty: input.difficulty,
        improvement: input.improvement,
        nextPlan: input.nextPlan,
        other: input.other,
        objectiveStatus: input.objectiveStatus,
        updatedById: actor.id,
      };
      const updated = await tx.journalPrivateNote.upsert({
        where: { journalId },
        create: { workspaceId, journalId, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalPrivateNoteUpdated,
        updated.version,
      );
      return { version: updated.version, updatedAt: updated.updatedAt };
    },
  );
}

export async function unscheduleJournal(
  actor: M01Actor,
  journalId: string,
  expectedVersion: number,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(
        tx,
        workspaceId,
        journalIdSchema.parse(journalId),
      );
      if (row.version !== expectedVersion) throw m04Error("STALE_VERSION");
      if (!row.scheduledPublishAt) return { version: row.version };
      const updated = await tx.journal.update({
        where: { id: journalId },
        data: {
          scheduledPublishAt: null,
          scheduledById: null,
          scheduledShareVersionIds: [],
          version: { increment: 1 },
        },
      });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalUnscheduled,
        updated.version,
      );
      return { version: updated.version };
    },
  );
}

export async function deleteJournal(
  actor: M01Actor,
  journalId: string,
  expectedVersion: number,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(
        tx,
        workspaceId,
        journalIdSchema.parse(journalId),
      );
      if (row.version !== expectedVersion) throw m04Error("STALE_VERSION");
      if (row.everPublished) throw m04Error("JOURNAL_ALREADY_PUBLISHED");
      const imageAssetIds = (
        await tx.journalImage.findMany({
          where: { workspaceId, journalId },
          select: { assetId: true },
        })
      ).map((item) => item.assetId);
      await tx.journal.update({
        where: { id: journalId },
        data: { draftRevisionId: null },
      });
      await tx.journalRevision.deleteMany({
        where: { workspaceId, journalId },
      });
      await tx.journal.delete({ where: { id: journalId } });
      // Chỉ đánh dấu ảnh của nhật ký vừa xóa khi không còn quan hệ tham chiếu.
      if (imageAssetIds.length)
        await tx.mediaAsset.updateMany({
          where: {
            workspaceId,
            id: { in: imageAssetIds },
            purpose: "JOURNAL_IMAGE",
            status: "READY",
            journalImages: { none: {} },
            documentVersions: { none: {} },
          },
          data: { status: "ORPHANED" },
        });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalDeleted,
        row.version + 1,
      );
      return { id: journalId };
    },
  );
}

const templateCommand = z.object({
  name: z.string().trim().min(1).max(100),
  draft: z.unknown(),
});

export async function listJournalTemplates(actor: M01Actor) {
  return teacherTransaction(actor, { write: false }, ({ tx, workspaceId }) =>
    tx.journalTemplate.findMany({
      where: { workspaceId },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        content: true,
        version: true,
        updatedAt: true,
      },
    }),
  );
}

export async function createJournalTemplate(actor: M01Actor, raw: unknown) {
  const input = templateCommand.parse(raw);
  const draft = parseDraft(input.draft).draft;
  if (collectImageIds(draft.body).length)
    throw m04Error("JOURNAL_CONTENT_INVALID", {
      reason: "TEMPLATE_HAS_IMAGES",
    });
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      if ((await tx.journalTemplate.count({ where: { workspaceId } })) >= 50)
        throw m04Error("TEMPLATE_LIMIT_REACHED");
      const row = await tx.journalTemplate.create({
        data: {
          workspaceId,
          name: input.name,
          normalizedName: input.name.toLocaleLowerCase(),
          content: json(draft),
          createdById: actor.id,
        },
      });
      await writeOutbox(tx, {
        type: M04_EVENTS.journalTemplateChanged,
        dedupeKey: `${M04_EVENTS.journalTemplateChanged}:${row.id}:${row.version}`,
        payload: { workspaceId, templateId: row.id },
      });
      return { id: row.id, version: row.version };
    },
  );
}

export async function updateJournalTemplate(
  actor: M01Actor,
  templateId: string,
  raw: unknown,
) {
  const input = templateCommand
    .extend({ expectedVersion: z.number().int().min(0) })
    .parse(raw);
  const draft = parseDraft(input.draft).draft;
  if (collectImageIds(draft.body).length)
    throw m04Error("JOURNAL_CONTENT_INVALID");
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.journalTemplate.findFirst({
        where: { id: templateId, workspaceId },
      });
      if (!row) throw m04Error("TEMPLATE_NOT_FOUND");
      if (row.version !== input.expectedVersion)
        throw m04Error("STALE_VERSION");
      const updated = await tx.journalTemplate.update({
        where: { id: templateId },
        data: {
          name: input.name,
          normalizedName: input.name.toLocaleLowerCase(),
          content: json(draft),
          version: { increment: 1 },
        },
      });
      await writeOutbox(tx, {
        type: M04_EVENTS.journalTemplateChanged,
        dedupeKey: `${M04_EVENTS.journalTemplateChanged}:${row.id}:${updated.version}`,
        payload: { workspaceId, templateId },
      });
      return { id: updated.id, version: updated.version };
    },
  );
}

export async function deleteJournalTemplate(
  actor: M01Actor,
  templateId: string,
  expectedVersion: number,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.journalTemplate.findFirst({
        where: { id: templateId, workspaceId },
      });
      if (!row) throw m04Error("TEMPLATE_NOT_FOUND");
      if (row.version !== expectedVersion) throw m04Error("STALE_VERSION");
      await tx.journalTemplate.delete({ where: { id: templateId } });
      await writeOutbox(tx, {
        type: M04_EVENTS.journalTemplateChanged,
        dedupeKey: `${M04_EVENTS.journalTemplateChanged}:${templateId}:deleted`,
        payload: { workspaceId, templateId },
      });
      return { id: templateId };
    },
  );
}

async function publishInTx(
  tx: Tx,
  workspaceId: string,
  journalId: string,
  actor: M01Actor,
  input: z.infer<typeof journalPublishSchema>,
) {
  // Cùng thứ tự khóa với lệnh hủy buổi: Lesson trước, Journal sau.
  const key = await tx.journal.findFirst({
    where: { id: journalId, workspaceId },
    select: { lessonId: true },
  });
  if (!key) throw m04Error("JOURNAL_NOT_FOUND");
  await tx.$queryRaw`SELECT id FROM "Lesson" WHERE id = ${key.lessonId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
  const row = await lockedJournal(tx, workspaceId, journalId);
  const revision = row.draftRevision;
  if (!revision) throw m04Error("JOURNAL_ALREADY_PUBLISHED");
  if (row.version !== input.expectedVersion) throw m04Error("STALE_VERSION");
  const now = await dbNow(tx);
  const correction =
    row.classroom.status === "COMPLETED" &&
    row.everPublished &&
    Boolean(input.correctionReason?.trim());
  if (
    (row.classroom.status !== "ACTIVE" && !correction) ||
    !["SCHEDULED", "COMPLETED"].includes(row.lesson.status)
  )
    throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
      reasons: ["LESSON_OR_CLASS_CLOSED"],
    });
  if (now < row.lesson.startsAt)
    throw m04Error("JOURNAL_TOO_EARLY", { startsAt: row.lesson.startsAt });
  const draft = revisionToDraft(revision);
  // PostgreSQL jsonb đổi thứ tự khóa; chuẩn hóa lại bằng parser chung trước khi kiểm.
  const normalized = normalizeJournalContent(draft.body);
  if (normalized.removed.length)
    throw m04Error("JOURNAL_NOT_PUBLISHABLE", { reasons: ["CONTENT_UNCLEAN"] });
  draft.body = normalized.content;
  assertPublishableContent(draft, {
    hasAttachments: revision.attachments.length > 0,
  });
  const versionIds = revision.attachments.map((item) => item.versionId);
  await assertVersionsReady({ tx, workspaceId }, versionIds);
  const missing = await listUnsharedVersions(
    { tx, workspaceId },
    row.classId,
    versionIds,
  );
  if (correction && missing.length)
    throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
      reasons: ["NEW_SHARES_AFTER_COMPLETION"],
    });
  if (
    missing.length !== input.confirmShareVersionIds.length ||
    missing.some((id) => !input.confirmShareVersionIds.includes(id))
  )
    throw m04Error("SHARES_CONFIRMATION_REQUIRED", { versionIds: missing });
  const imageIds = collectImageIds(draft.body);
  if (imageIds.length) {
    const ready = await tx.journalImage.count({
      where: {
        workspaceId,
        journalId,
        id: { in: imageIds },
        asset: { status: "READY" },
      },
    });
    if (ready !== imageIds.length)
      throw m04Error("OBJECT_NOT_READY", { imageIds });
  }
  const shares = await ensureClassShares(
    { tx, workspaceId },
    {
      classId: row.classId,
      versionIds,
      actorId: actor.id,
      requestId: actor.requestId,
      actionId: `${journalId}:${row.version + 1}`,
    },
  );
  for (const attachment of revision.attachments) {
    await tx.journalAttachment.update({
      where: { id: attachment.id },
      data: { shareId: shares.get(attachment.versionId) },
    });
  }
  // Trigger bất biến của DB chặn đổi đính kèm sau khi publishedAt được ghi.
  await tx.journalRevision.update({
    where: { id: revision.id },
    data: {
      publishedAt: now,
      publishedById: actor.id,
      changeNote: input.changeNote,
      correctionReason: input.correctionReason ?? revision.correctionReason,
    },
  });
  const updated = await tx.journal.update({
    where: { id: journalId },
    data: {
      publishedRevisionId: revision.id,
      draftRevisionId: null,
      status: "PUBLISHED",
      everPublished: true,
      lastPublishedAt: now,
      scheduledPublishAt: null,
      scheduledById: null,
      scheduledShareVersionIds: [],
      notifyOnPublish: input.notify,
      unpublishedAt: null,
      unpublishReason: null,
      unpublishNote: null,
      version: { increment: 1 },
    },
  });
  await event(
    tx,
    actor,
    workspaceId,
    journalId,
    M04_EVENTS.journalPublished,
    updated.version,
    {
      classId: row.classId,
      lessonId: row.lessonId,
      revisionId: revision.id,
      notify: input.notify,
    },
  );
  return { id: journalId, status: updated.status, version: updated.version };
}

export async function publishJournal(
  actor: M01Actor,
  journalId: string,
  raw: unknown,
  options?: IdempotencyOptions,
) {
  const input = journalPublishSchema.parse(raw);
  try {
    return await withIdempotency(
      {
        actorId: actor.id,
        operation: "m04.journal.publish",
        key: options?.idempotencyKey,
        payload: { journalId, input },
      },
      (guard) =>
        teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
          guard(tx, () =>
            publishInTx(
              tx,
              workspaceId,
              journalIdSchema.parse(journalId),
              actor,
              input,
            ),
          ),
        ),
    );
  } catch (error) {
    throw mapM04TriggerViolation(error) ?? error;
  }
}

export async function scheduleJournal(
  actor: M01Actor,
  journalId: string,
  raw: unknown,
) {
  const input = journalScheduleSchema.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(tx, workspaceId, journalId);
      if (!row.draftRevision || row.version !== input.expectedVersion)
        throw m04Error("STALE_VERSION");
      if (
        row.classroom.status !== "ACTIVE" ||
        !["SCHEDULED", "COMPLETED"].includes(row.lesson.status)
      )
        throw m04Error("JOURNAL_NOT_PUBLISHABLE");
      const now = await dbNow(tx);
      const at = new Date(input.scheduledPublishAt);
      if (at < now || at < row.lesson.startsAt)
        throw m04Error("JOURNAL_TOO_EARLY");
      const draft = revisionToDraft(row.draftRevision);
      const normalized = normalizeJournalContent(draft.body);
      if (normalized.removed.length)
        throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
          reasons: ["CONTENT_UNCLEAN"],
        });
      draft.body = normalized.content;
      assertPublishableContent(draft, {
        hasAttachments: row.draftRevision.attachments.length > 0,
      });
      const imageIds = collectImageIds(draft.body);
      if (imageIds.length) {
        const ready = await tx.journalImage.count({
          where: {
            workspaceId,
            journalId,
            id: { in: imageIds },
            asset: { status: "READY" },
          },
        });
        if (ready !== imageIds.length)
          throw m04Error("OBJECT_NOT_READY", { imageIds });
      }
      const ids = row.draftRevision.attachments.map((item) => item.versionId);
      await assertVersionsReady({ tx, workspaceId }, ids);
      const missing = await listUnsharedVersions(
        { tx, workspaceId },
        row.classId,
        ids,
      );
      if (
        missing.length !== input.confirmShareVersionIds.length ||
        missing.some((id) => !input.confirmShareVersionIds.includes(id))
      )
        throw m04Error("SHARES_CONFIRMATION_REQUIRED", { versionIds: missing });
      const updated = await tx.journal.update({
        where: { id: journalId },
        data: {
          scheduledPublishAt: at,
          scheduledById: actor.id,
          scheduledShareVersionIds: missing,
          notifyOnPublish: input.notify,
          version: { increment: 1 },
        },
      });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalScheduled,
        updated.version,
      );
      return { version: updated.version, scheduledPublishAt: at };
    },
  );
}

export async function unpublishJournal(
  actor: M01Actor,
  journalId: string,
  raw: unknown,
) {
  const input = journalUnpublishSchema.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await lockedJournal(tx, workspaceId, journalId);
      if (row.version !== input.expectedVersion)
        throw m04Error("STALE_VERSION");
      if (row.status !== "PUBLISHED") throw m04Error("JOURNAL_NOT_PUBLISHABLE");
      const updated = await tx.journal.update({
        where: { id: journalId },
        data: {
          status: "UNPUBLISHED",
          unpublishedAt: await dbNow(tx),
          unpublishReason: "MANUAL",
          unpublishNote: input.reason,
          version: { increment: 1 },
        },
      });
      await event(
        tx,
        actor,
        workspaceId,
        journalId,
        M04_EVENTS.journalUnpublished,
        updated.version,
        { classId: row.classId, reason: "MANUAL" },
      );
      return { status: updated.status, version: updated.version };
    },
  );
}

export async function getStudentJournals(
  actor: M01Actor,
  membershipId: string,
  q?: string,
) {
  return studentReadTransaction(actor, async (tx) => {
    const rows = await memberJournals(tx, journalIdSchema.parse(membershipId));
    const term = q
      ?.trim()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLocaleLowerCase();
    const visible = term
      ? rows.filter((row) => row.searchText.toLocaleLowerCase().includes(term))
      : rows;
    const result = [];
    for (const row of visible) {
      const attachments = [];
      for (const item of row.attachments)
        attachments.push({
          ...item,
          assetId:
            (await memberDocumentByShare(tx, membershipId, item.shareId))
              ?.assetId ?? null,
        });
      result.push({ ...row, attachments });
    }
    return result;
  });
}

export async function getStudentJournal(
  actor: M01Actor,
  membershipId: string,
  journalId: string,
) {
  return studentReadTransaction(actor, async (tx) => {
    const row = await memberJournalById(
      tx,
      journalIdSchema.parse(membershipId),
      journalIdSchema.parse(journalId),
    );
    if (!row) throw m04Error("JOURNAL_NOT_FOUND");
    const attachments = [];
    for (const item of row.attachments)
      attachments.push({
        ...item,
        assetId:
          (await memberDocumentByShare(tx, membershipId, item.shareId))
            ?.assetId ?? null,
      });
    return { ...row, attachments };
  });
}

/** Chỉ phục vụ object nằm trong projection của bản nhật ký học viên đọc được. */
export async function serveStudentJournalFile(
  actor: M01Actor,
  input: { membershipId: string; journalId: string; assetId: string },
  options: { mode: ServeMode; range: string | null },
) {
  const { membershipId, journalId, assetId } = input;
  if (!membershipId || !journalId || !assetId)
    throw m04Error("FILE_NOT_FOUND", undefined, 404);
  const access = await studentReadTransaction(actor, async (tx) => {
    const row = await memberJournalById(tx, membershipId, journalId);
    if (!row) return null;
    const member = await memberAccess(tx, membershipId);
    if (!member || member.mode === "NONE") return null;
    const shares = [];
    for (const item of row.attachments)
      shares.push(await memberDocumentByShare(tx, membershipId, item.shareId));
    const attachment = shares.find((item) => item?.assetId === assetId);
    return {
      workspaceId: member.workspaceId,
      imageIds: row.imageIds,
      allowDownload: attachment?.allowDownload ?? false,
      attachmentFound: Boolean(attachment),
    };
  });
  if (!access) throw m04Error("FILE_NOT_FOUND", undefined, 404);
  const imageFound = await m04SystemWorkspaceTransaction(
    access.workspaceId,
    actor.requestId,
    async (tx) =>
      await tx.journalImage.findFirst({
        where: {
          workspaceId: access.workspaceId,
          journalId,
          OR: [{ assetId }, { id: assetId }],
          id: { in: access.imageIds },
        },
        select: { assetId: true },
      }),
  );
  if (!imageFound && !access.attachmentFound)
    throw m04Error("FILE_NOT_FOUND", undefined, 404);
  return serveMemberObject(
    actor,
    {
      membershipId,
      assetId: imageFound?.assetId ?? assetId,
      allowDownload: !imageFound && access.allowDownload,
    },
    options,
  );
}

registerObjectHooks("JOURNAL_IMAGE", {
  async onReserved(tx, ctx) {
    if (!ctx.context.journalId || !ctx.uploaderId)
      throw m04Error("JOURNAL_NOT_FOUND");
    await tx.journalImage.create({
      data: {
        workspaceId: ctx.workspaceId,
        journalId: ctx.context.journalId,
        assetId: ctx.assetId,
        createdById: ctx.uploaderId,
      },
    });
  },
  async onCancelled(tx, ctx) {
    await tx.journalImage.deleteMany({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
    });
  },
  async onRejected(tx, ctx) {
    await tx.journalImage.deleteMany({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
    });
  },
});

registerPurposeGuard("JOURNAL_IMAGE", async (tx, _actor, ctx) => {
  const journalId = ctx.context.journalId;
  if (!journalId) throw m04Error("JOURNAL_NOT_FOUND");
  await tx.$queryRaw`SELECT id FROM "Journal" WHERE id = ${journalId} AND "workspaceId" = ${ctx.workspaceId} FOR UPDATE`;
  const row = await tx.journal.findFirst({
    where: { id: journalId, workspaceId: ctx.workspaceId },
    select: {
      status: true,
      draftRevisionId: true,
      classroom: { select: { status: true } },
      lesson: { select: { status: true } },
      images: {
        where: {
          asset: {
            status: {
              in: ["PENDING", "UPLOADED", "SCANNING", "FAILED", "READY"],
            },
          },
        },
        select: { id: true },
      },
    },
  });
  if (
    !row ||
    !row.draftRevisionId ||
    row.images.length >= 20 ||
    row.classroom.status === "COMPLETED" ||
    row.lesson.status === "CANCELLED" ||
    ctx.group !== "IMAGE"
  )
    throw m04Error("JOURNAL_CONTENT_INVALID", {
      reason: "IMAGE_LIMIT_OR_LOCKED",
    });
});

registerLessonHook({
  key: "m04.journal",
  async onChange(ctx, change) {
    if (change.kind === "restored") return;
    const rows = await ctx.tx.journal.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        lessonId: { in: [...change.lessonIds] },
      },
      include: { lesson: true },
    });
    for (const row of rows) {
      const cancel = change.kind === "cancelled";
      const clearSchedule =
        cancel ||
        (row.scheduledPublishAt &&
          row.scheduledPublishAt < row.lesson.startsAt);
      const published = cancel && row.status === "PUBLISHED";
      const hadSchedule = Boolean(row.scheduledPublishAt && clearSchedule);
      if (!published && !hadSchedule) continue;
      const updated = await ctx.tx.journal.update({
        where: { id: row.id },
        data: {
          ...(clearSchedule
            ? {
                scheduledPublishAt: null,
                scheduledById: null,
                scheduledShareVersionIds: [],
              }
            : {}),
          ...(published
            ? {
                status: "UNPUBLISHED",
                unpublishedAt: ctx.now,
                unpublishReason: "LESSON_CANCELLED",
              }
            : {}),
          version: { increment: 1 },
        },
      });
      if (published)
        await writeOutbox(ctx.tx, {
          type: M04_EVENTS.journalUnpublished,
          dedupeKey: `${M04_EVENTS.journalUnpublished}:${row.id}:${updated.version}`,
          payload: {
            workspaceId: ctx.workspaceId,
            journalId: row.id,
            classId: row.classId,
            reason: "LESSON_CANCELLED",
          },
        });
      if (hadSchedule)
        await writeOutbox(ctx.tx, {
          type: M04_EVENTS.journalScheduleFailed,
          dedupeKey: `${M04_EVENTS.journalScheduleFailed}:${row.id}:${updated.version}`,
          payload: {
            workspaceId: ctx.workspaceId,
            journalId: row.id,
            teacherId: row.scheduledById ?? row.createdById,
            reasons: [cancel ? "LESSON_CANCELLED" : "LESSON_RESCHEDULED"],
          },
        });
      await writeAudit(ctx.tx, {
        actorId: ctx.actorId ?? undefined,
        action: published
          ? M04_EVENTS.journalUnpublished
          : M04_EVENTS.journalScheduleFailed,
        targetType: "Journal",
        targetId: row.id,
        workspaceId: ctx.workspaceId,
        after: { version: updated.version, status: updated.status },
        requestId: ctx.requestId,
      });
    }
  },
});

registerCompletionEffect({
  key: "m04.materials.journals",
  async onComplete(ctx) {
    await ctx.tx.journal.updateMany({
      where: {
        workspaceId: ctx.workspaceId,
        classId: ctx.classId,
        scheduledPublishAt: { not: null },
      },
      data: {
        scheduledPublishAt: null,
        scheduledById: null,
        scheduledShareVersionIds: [],
      },
    });
    if (ctx.mode !== "MATERIALS_AND_RESULTS") return;
    const rows = await ctx.tx.journal.findMany({
      where: {
        workspaceId: ctx.workspaceId,
        classId: ctx.classId,
        status: "PUBLISHED",
        publishedRevisionId: { not: null },
      },
      select: { id: true, publishedRevisionId: true },
    });
    await recordCompletionMaterial(ctx.tx, {
      workspaceId: ctx.workspaceId,
      classId: ctx.classId,
      completedAt: ctx.now,
      items: rows.map((row) => ({
        kind: "JOURNAL" as const,
        journalId: row.id,
        revisionId: row.publishedRevisionId!,
      })),
    });
  },
  async preview(ctx) {
    return {
      journals: await ctx.tx.journal.count({
        where: {
          workspaceId: ctx.workspaceId,
          classId: ctx.classId,
          status: "PUBLISHED",
        },
      }),
    };
  },
});

/** Worker bên Claude gọi hàm này mỗi phút; nhánh Nhật ký chỉ xuất hàm, không khởi động worker. */
export async function publishDueJournals(ctx: { now: Date; limit: number }) {
  const due = await systemTransaction("m04.journal.due", (tx) =>
    tx.journal.findMany({
      where: { scheduledPublishAt: { lte: ctx.now } },
      orderBy: { scheduledPublishAt: "asc" },
      take: Math.max(0, Math.min(ctx.limit, 100)),
      select: { id: true, workspaceId: true },
    }),
  );
  let published = 0;
  let failed = 0;
  for (const item of due) {
    const requestId = `m04.journal.due:${item.id}:${ctx.now.toISOString()}`;
    try {
      const result = await m04SystemWorkspaceTransaction(
        item.workspaceId,
        requestId,
        async (tx) => {
          if (!(await workspaceIsActive(tx, item.workspaceId))) return "PAUSED";
          const row = await tx.journal.findFirst({
            where: { id: item.id, workspaceId: item.workspaceId },
            select: {
              version: true,
              createdById: true,
              scheduledById: true,
              scheduledPublishAt: true,
              scheduledShareVersionIds: true,
              notifyOnPublish: true,
            },
          });
          if (
            !row?.scheduledPublishAt ||
            row.scheduledPublishAt > (await dbNow(tx))
          )
            return "SKIPPED";
          const actor: M01Actor = {
            id: row.scheduledById ?? row.createdById,
            role: "TEACHER",
            requestId,
          };
          await publishInTx(tx, item.workspaceId, item.id, actor, {
            expectedVersion: row.version,
            confirmShareVersionIds: row.scheduledShareVersionIds,
            notify: row.notifyOnPublish,
          });
          return "PUBLISHED";
        },
      );
      if (result === "PUBLISHED") published++;
    } catch (error) {
      const code =
        error instanceof Error && "code" in error
          ? String((error as Error & { code: unknown }).code)
          : "JOURNAL_NOT_PUBLISHABLE";
      const cleared = await m04SystemWorkspaceTransaction(
        item.workspaceId,
        requestId,
        async (tx) => {
          const row = await lockedJournal(tx, item.workspaceId, item.id);
          if (
            !row.scheduledPublishAt ||
            row.scheduledPublishAt > (await dbNow(tx))
          )
            return false;
          const updated = await tx.journal.update({
            where: { id: item.id },
            data: {
              scheduledPublishAt: null,
              scheduledById: null,
              scheduledShareVersionIds: [],
              version: { increment: 1 },
            },
          });
          await writeOutbox(tx, {
            type: M04_EVENTS.journalScheduleFailed,
            dedupeKey: `${M04_EVENTS.journalScheduleFailed}:${item.id}:${updated.version}`,
            payload: {
              workspaceId: item.workspaceId,
              journalId: item.id,
              teacherId: row.scheduledById ?? row.createdById,
              reasons: [code],
            },
          });
          return true;
        },
      );
      if (cleared) failed++;
    }
  }
  return { published, failed };
}
