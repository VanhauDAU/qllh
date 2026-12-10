/**
 * Chia sẻ theo phiên bản + lớp (thiết kế 8.9, `DOCUMENT-032–046`). Mỗi
 * (phiên bản, lớp) tối đa một chia sẻ chưa thu hồi (`document_share_live`).
 * Thu hồi chặn mọi đường đọc qua chia sẻ đó ngay; không xóa object, không đụng
 * lớp khác. Chia sẻ lại tạo hàng mới, không tự gắn lại buổi đã gỡ.
 */
import type { Prisma } from "@qllh/database";
import {
  DomainError,
  isPreviewable,
  M04_EVENTS,
  M04_LIMITS,
  m04ReasonSchema,
  shareState,
} from "@qllh/domain";
import { z } from "zod";
import {
  withIdempotency,
  writeAudit,
  writeOutbox,
  type IdempotencyOptions,
} from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  dbNow,
  m04Error,
  mapM04UniqueViolation,
  teacherTransaction,
} from "../shared";
import {
  assertLibraryVersion,
  libraryEvent,
  lockLibrary,
  versionSelect,
  versionSummary,
  type Scope,
  type VersionSummary,
  libraryIdSchema,
} from "./common";
import { folderSubtreeIds } from "./folders";
import { versionUsage, type LessonUsage } from "./usage";

const title = z
  .string()
  .trim()
  .max(M04_LIMITS.shareTitleMax)
  .nullable()
  .optional();
const shareDescription = z
  .string()
  .trim()
  .max(M04_LIMITS.shareDescriptionMax)
  .nullable()
  .optional();

const createSchema = z
  .object({
    versionId: libraryIdSchema.optional(),
    documentId: libraryIdSchema.optional(),
    folderId: libraryIdSchema.optional(),
    classIds: z.array(libraryIdSchema).min(1).max(50),
    title,
    description: shareDescription,
    allowDownload: z.boolean().default(true),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date().nullable().optional(),
  })
  .refine(
    (value) =>
      [value.versionId, value.documentId, value.folderId].filter(Boolean)
        .length === 1,
    "ONE_SOURCE",
  );

const updateSchema = z.object({
  expectedVersion: z.number().int().min(0),
  title,
  description: shareDescription,
  allowDownload: z.boolean().optional(),
  startsAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().nullable().optional(),
});

const revokeSchema = z.object({ reason: m04ReasonSchema });

const switchPreviewSchema = z.object({ versionId: libraryIdSchema });
const switchSchema = z.object({
  versionId: libraryIdSchema,
  lessonDocumentIds: z.array(libraryIdSchema).max(200).default([]),
  revokeOld: z.boolean().default(false),
  reason: m04ReasonSchema.optional(),
});

export type ShareItemResult = {
  versionId: string;
  documentId: string;
  classId: string;
  ok: boolean;
  shareId?: string;
  code?: string;
};

type ShareSource = {
  versionId: string;
  documentId: string;
  name: string;
  summary: VersionSummary;
};

async function sourceVersions(
  scope: Scope,
  input: z.infer<typeof createSchema>,
): Promise<{ items: ShareSource[]; skipped: ShareItemResult[] }> {
  const { tx, workspaceId } = scope;
  if (input.versionId || input.documentId) {
    const version = input.versionId
      ? await tx.documentVersion.findFirst({
          where: {
            workspaceId,
            id: input.versionId,
            document: { purgedAt: null },
          },
          select: {
            ...versionSelect,
            documentId: true,
            document: { select: { name: true } },
          },
        })
      : await tx.document
          .findFirst({
            where: {
              workspaceId,
              id: input.documentId,
              purgedAt: null,
              trashedAt: null,
            },
            select: {
              currentVersion: {
                select: {
                  ...versionSelect,
                  documentId: true,
                  document: { select: { name: true } },
                },
              },
            },
          })
          .then((row) => row?.currentVersion ?? null);
    if (!version)
      throw m04Error(
        input.versionId ? "VERSION_NOT_FOUND" : "DOCUMENT_NOT_FOUND",
      );
    return {
      items: [
        {
          versionId: version.id,
          documentId: version.documentId,
          name: version.document.name,
          summary: versionSummary(version),
        },
      ],
      skipped: [],
    };
  }
  const folders = await folderSubtreeIds(scope, input.folderId!);
  if (!folders.length) throw m04Error("FOLDER_NOT_FOUND");
  const documents = await tx.document.findMany({
    where: {
      workspaceId,
      folderId: { in: folders },
      trashedAt: null,
      purgedAt: null,
    },
    orderBy: { normalizedName: "asc" },
    select: {
      id: true,
      name: true,
      currentVersion: { select: versionSelect },
    },
  });
  const items: ShareSource[] = [];
  const skipped: ShareItemResult[] = [];
  for (const document of documents) {
    const summary = document.currentVersion
      ? versionSummary(document.currentVersion)
      : null;
    if (!summary || summary.state !== "READY") {
      for (const classId of input.classIds)
        skipped.push({
          versionId: summary?.id ?? "",
          documentId: document.id,
          classId,
          ok: false,
          code: "OBJECT_NOT_READY",
        });
      continue;
    }
    items.push({
      versionId: summary.id,
      documentId: document.id,
      name: document.name,
      summary,
    });
  }
  return { items, skipped };
}

/**
 * Tạo chia sẻ: một tài liệu cho nhiều lớp, hoặc cả thư mục cho lớp. Mục không
 * đủ điều kiện được bỏ qua và báo theo từng mục (`DOCUMENT-054`). Một outbox
 * `m04.document.shared` cho mỗi lớp trong lần thao tác.
 */
export async function createShares(
  actor: M02Actor,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  const input = createSchema.parse(rawInput);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m04.share.create",
      key: options?.idempotencyKey,
      payload: input,
    },
    (guard) =>
      mapShareErrors(() =>
        teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
          guard(tx, async () => {
            const scope = { tx, workspaceId };
            await lockLibrary(tx, workspaceId);
            const now = await dbNow(tx);
            const startsAt = input.startsAt ?? now;
            const expiresAt = input.expiresAt ?? null;
            if (expiresAt && expiresAt <= startsAt)
              throw new DomainError("VALIDATION_ERROR", undefined, 400, {
                field: "expiresAt",
              });
            const { items, skipped } = await sourceVersions(scope, input);
            const classes = await tx.classroom.findMany({
              where: { workspaceId, id: { in: input.classIds } },
              select: { id: true, status: true },
            });
            const classStatus = new Map(
              classes.map((row) => [row.id, row.status]),
            );
            const existing = await tx.documentShare.findMany({
              where: {
                workspaceId,
                revokedAt: null,
                classId: { in: input.classIds },
                versionId: { in: items.map((item) => item.versionId) },
              },
              select: { id: true, versionId: true, classId: true },
            });
            const existingKey = new Map(
              existing.map((row) => [
                `${row.versionId}:${row.classId}`,
                row.id,
              ]),
            );
            const results: ShareItemResult[] = [...skipped];
            const created = new Map<string, string[]>();
            for (const classId of [...new Set(input.classIds)]) {
              for (const item of items) {
                const base = {
                  versionId: item.versionId,
                  documentId: item.documentId,
                  classId,
                };
                const status = classStatus.get(classId);
                if (!status) {
                  results.push({ ...base, ok: false, code: "CLASS_NOT_FOUND" });
                  continue;
                }
                if (status !== "ACTIVE") {
                  results.push({
                    ...base,
                    ok: false,
                    code: "SHARE_NOT_ALLOWED",
                  });
                  continue;
                }
                if (item.summary.state !== "READY") {
                  results.push({
                    ...base,
                    ok: false,
                    code: "OBJECT_NOT_READY",
                  });
                  continue;
                }
                if (
                  !input.allowDownload &&
                  item.summary.group !== "LINK" &&
                  !(item.summary.group && isPreviewable(item.summary.group))
                ) {
                  results.push({
                    ...base,
                    ok: false,
                    code: "PREVIEW_UNSUPPORTED",
                  });
                  continue;
                }
                const already = existingKey.get(`${item.versionId}:${classId}`);
                if (already) {
                  results.push({
                    ...base,
                    ok: false,
                    code: "SHARE_EXISTS",
                    shareId: already,
                  });
                  continue;
                }
                const share = await tx.documentShare.create({
                  data: {
                    workspaceId,
                    versionId: item.versionId,
                    classId,
                    title: input.title || null,
                    description: input.description || null,
                    allowDownload: input.allowDownload,
                    startsAt,
                    expiresAt,
                    createdById: actor.id,
                  },
                });
                results.push({ ...base, ok: true, shareId: share.id });
                created.set(classId, [
                  ...(created.get(classId) ?? []),
                  share.id,
                ]);
              }
            }
            for (const [classId, shareIds] of created) {
              await writeAudit(tx, {
                actorId: actor.id,
                action: "m04.share.created",
                targetType: "Classroom",
                targetId: classId,
                workspaceId,
                after: { shareIds },
                requestId: actor.requestId,
              });
              await writeOutbox(tx, {
                type: M04_EVENTS.documentShared,
                dedupeKey: `${M04_EVENTS.documentShared}:${classId}:${actor.requestId}`,
                payload: {
                  workspaceId,
                  classId,
                  shareIds,
                  actionId: actor.requestId,
                },
              });
            }
            const createdCount = results.filter((row) => row.ok).length;
            return {
              results,
              created: createdCount,
              skipped: results.length - createdCount,
            };
          }),
        ),
      ),
  );
}

async function mapShareErrors<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    throw mapM04UniqueViolation(error) ?? error;
  }
}

async function loadShare({ tx, workspaceId }: Scope, shareId: string) {
  const share = await tx.documentShare.findFirst({
    where: { workspaceId, id: shareId },
    include: {
      docVersion: { select: { documentId: true, number: true } },
      classroom: { select: { status: true, name: true, code: true } },
    },
  });
  if (!share) throw m04Error("SHARE_NOT_FOUND");
  return share;
}

export async function updateShare(
  actor: M02Actor,
  shareId: string,
  rawInput: unknown,
) {
  const input = updateSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const share = await loadShare({ tx, workspaceId }, shareId);
      if (share.revokedAt)
        throw m04Error("SHARE_NOT_ALLOWED", { reason: "REVOKED" });
      assertLibraryVersion(share.version, input.expectedVersion);
      const startsAt = input.startsAt ?? share.startsAt;
      const expiresAt =
        input.expiresAt === undefined ? share.expiresAt : input.expiresAt;
      if (expiresAt && expiresAt <= startsAt)
        throw new DomainError("VALIDATION_ERROR", undefined, 400, {
          field: "expiresAt",
        });
      const allowDownload = input.allowDownload ?? share.allowDownload;
      if (!allowDownload) {
        const version = await tx.documentVersion.findFirst({
          where: { workspaceId, id: share.versionId },
          select: versionSelect,
        });
        const group = version ? versionSummary(version).group : null;
        if (group !== "LINK" && !(group && isPreviewable(group)))
          throw m04Error("PREVIEW_UNSUPPORTED");
      }
      const data: Prisma.DocumentShareUpdateInput = {
        startsAt,
        expiresAt,
        allowDownload,
        version: { increment: 1 },
      };
      if (input.title !== undefined) data.title = input.title || null;
      if (input.description !== undefined)
        data.description = input.description || null;
      const updated = await tx.documentShare.update({
        where: { id: share.id },
        data,
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.shareUpdated,
        targetType: "DocumentShare",
        targetId: share.id,
        payload: { classId: share.classId },
        dedupe: String(updated.version),
      });
      return { id: updated.id, version: updated.version };
    },
  );
}

export async function revokeShare(
  actor: M02Actor,
  shareId: string,
  rawInput: unknown,
) {
  const input = revokeSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const share = await loadShare({ tx, workspaceId }, shareId);
      if (share.revokedAt) return { id: share.id };
      const now = await dbNow(tx);
      await tx.documentShare.update({
        where: { id: share.id },
        data: {
          revokedAt: now,
          revokeReason: input.reason,
          revokedById: actor.id,
          version: { increment: 1 },
        },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.shareRevoked,
        targetType: "DocumentShare",
        targetId: share.id,
        payload: { classId: share.classId, versionId: share.versionId },
        reason: input.reason,
      });
      return { id: share.id };
    },
  );
}

/** Nơi trong lớp đang dùng chia sẻ (buổi gắn qua chia sẻ, nhật ký dùng phiên bản). */
async function shareLocations(
  scope: Scope,
  share: { id: string; versionId: string; classId: string },
) {
  const usage = await versionUsage(scope, [share.versionId]);
  return {
    lessons: usage.lessons.filter((row) => row.classId === share.classId),
    journals: usage.journals.filter((row) => row.classId === share.classId),
  };
}

export async function shareImpact(actor: M02Actor, shareId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const share = await loadShare(scope, shareId);
      const students = await tx.membership.count({
        where: {
          workspaceId,
          classId: share.classId,
          status: { in: ["ACTIVE", "PAUSED"] },
        },
      });
      return {
        shareId: share.id,
        classId: share.classId,
        className: share.classroom.name,
        students,
        ...(await shareLocations(scope, share)),
      };
    },
  );
}

/** Bước xem trước của "Đổi phiên bản cho lớp" (`DOCUMENT-039`). */
export async function previewShareSwitch(
  actor: M02Actor,
  shareId: string,
  rawInput: unknown,
) {
  const input = switchPreviewSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const share = await loadShare(scope, shareId);
      const target = await tx.documentVersion.findFirst({
        where: {
          workspaceId,
          id: input.versionId,
          documentId: share.docVersion.documentId,
          trashedAt: null,
        },
        select: versionSelect,
      });
      if (!target) throw m04Error("VERSION_NOT_FOUND");
      const existing = await tx.documentShare.findFirst({
        where: {
          workspaceId,
          classId: share.classId,
          versionId: target.id,
          revokedAt: null,
        },
        select: { id: true },
      });
      const locations = await shareLocations(scope, share);
      return {
        shareId: share.id,
        classId: share.classId,
        className: share.classroom.name,
        fromNumber: share.docVersion.number,
        to: versionSummary(target),
        targetShareId: existing?.id ?? null,
        lessons: locations.lessons,
        /** Nhật ký nháp dùng bản cũ: giáo viên cập nhật trong trang nhật ký. */
        journals: locations.journals,
      };
    },
  );
}

/**
 * Đổi phiên bản đang chia sẻ cho MỘT lớp: tạo (hoặc dùng lại) chia sẻ cho
 * phiên bản mới, chuyển các buổi được chọn sang chia sẻ mới, tùy chọn thu hồi
 * chia sẻ cũ (`DOCUMENT-039/040`). Không đụng lớp khác, nhật ký đã đăng.
 */
export async function switchShareVersion(
  actor: M02Actor,
  shareId: string,
  rawInput: unknown,
) {
  const input = switchSchema.parse(rawInput);
  if (input.revokeOld && !input.reason)
    throw new DomainError("VALIDATION_ERROR", undefined, 400, {
      field: "reason",
    });
  return mapShareErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      await lockLibrary(tx, workspaceId);
      const share = await loadShare(scope, shareId);
      if (share.revokedAt)
        throw m04Error("SHARE_NOT_ALLOWED", { reason: "REVOKED" });
      if (share.classroom.status !== "ACTIVE")
        throw m04Error("SHARE_NOT_ALLOWED", { reason: "CLASS_NOT_ACTIVE" });
      const target = await tx.documentVersion.findFirst({
        where: {
          workspaceId,
          id: input.versionId,
          documentId: share.docVersion.documentId,
          trashedAt: null,
        },
        select: versionSelect,
      });
      if (!target) throw m04Error("VERSION_NOT_FOUND");
      if (versionSummary(target).state !== "READY")
        throw m04Error("OBJECT_NOT_READY", { versionIds: [target.id] });
      if (target.id === share.versionId) return { shareId: share.id, moved: 0 };
      const now = await dbNow(tx);
      const existing = await tx.documentShare.findFirst({
        where: {
          workspaceId,
          classId: share.classId,
          versionId: target.id,
          revokedAt: null,
        },
        select: { id: true },
      });
      const targetShare =
        existing ??
        (await tx.documentShare.create({
          data: {
            workspaceId,
            versionId: target.id,
            classId: share.classId,
            title: share.title,
            description: share.description,
            allowDownload: share.allowDownload,
            startsAt: now > share.startsAt ? now : share.startsAt,
            expiresAt:
              share.expiresAt && share.expiresAt > now ? share.expiresAt : null,
            createdById: actor.id,
          },
          select: { id: true },
        }));
      const selected = input.lessonDocumentIds.length
        ? await tx.lessonDocument.findMany({
            where: {
              workspaceId,
              id: { in: input.lessonDocumentIds },
              versionId: share.versionId,
              removedAt: null,
              lesson: { classId: share.classId },
            },
          })
        : [];
      let moved = 0;
      for (const row of selected) {
        await tx.lessonDocument.update({
          where: { id: row.id },
          data: { removedAt: now, removedById: actor.id },
        });
        const already = await tx.lessonDocument.findFirst({
          where: {
            workspaceId,
            lessonId: row.lessonId,
            versionId: target.id,
            removedAt: null,
          },
          select: { id: true },
        });
        if (!already)
          await tx.lessonDocument.create({
            data: {
              workspaceId,
              lessonId: row.lessonId,
              versionId: target.id,
              shareId: targetShare.id,
              position: row.position,
              attachedById: actor.id,
            },
          });
        moved += 1;
      }
      if (input.revokeOld)
        await tx.documentShare.update({
          where: { id: share.id },
          data: {
            revokedAt: now,
            revokeReason: input.reason!,
            revokedById: actor.id,
            version: { increment: 1 },
          },
        });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.shareVersionSwitched,
        targetType: "DocumentShare",
        targetId: share.id,
        payload: {
          classId: share.classId,
          newShareId: targetShare.id,
          revokedOld: input.revokeOld,
          lessons: moved,
        },
        reason: input.reason,
      });
      if (!existing)
        await writeOutbox(tx, {
          type: M04_EVENTS.documentShared,
          dedupeKey: `${M04_EVENTS.documentShared}:${share.classId}:${actor.requestId}`,
          payload: {
            workspaceId,
            classId: share.classId,
            shareIds: [targetShare.id],
            actionId: actor.requestId,
          },
        });
      return { shareId: targetShare.id, moved };
    }),
  );
}

export type ClassShareRow = {
  id: string;
  documentId: string;
  documentCode: string;
  documentName: string;
  kind: "FILE" | "LINK";
  title: string | null;
  description: string | null;
  allowDownload: boolean;
  startsAt: Date;
  expiresAt: Date | null;
  revokedAt: Date | null;
  revokeReason: string | null;
  state: ReturnType<typeof shareState>;
  version: VersionSummary;
  currentNumber: number | null;
  currentVersionId: string | null;
  /** Đã có phiên bản mới hơn mà lớp chưa được chia sẻ. */
  outdated: boolean;
  lessons: Array<
    Pick<
      LessonUsage,
      | "id"
      | "lessonId"
      | "lessonCode"
      | "lessonTitle"
      | "lessonStartsAt"
      | "lessonStatus"
    >
  >;
  rowVersion: number;
};

/** Tab Tài liệu của lớp (thiết kế 12.3). */
export async function listClassShares(
  actor: M02Actor,
  classId: string,
  rawInput: unknown = {},
) {
  const input = z
    .object({
      includeRevoked: z
        .union([z.boolean(), z.enum(["true", "false"])])
        .optional(),
    })
    .parse(rawInput);
  const includeRevoked =
    input.includeRevoked === true || input.includeRevoked === "true";
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
        select: { id: true, status: true, name: true },
      });
      if (!classroom) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
      const now = await dbNow(tx);
      const shares = await tx.documentShare.findMany({
        where: {
          workspaceId,
          classId,
          ...(includeRevoked ? {} : { revokedAt: null }),
          docVersion: { document: { purgedAt: null } },
        },
        orderBy: { createdAt: "desc" },
        include: {
          docVersion: {
            select: {
              ...versionSelect,
              document: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  kind: true,
                  currentVersion: { select: { id: true, number: true } },
                },
              },
            },
          },
          lessonDocuments: {
            where: { removedAt: null },
            include: {
              lesson: {
                select: {
                  code: true,
                  title: true,
                  startsAt: true,
                  status: true,
                },
              },
            },
          },
        },
      });
      const liveVersionIds = new Set(
        shares.filter((row) => !row.revokedAt).map((row) => row.versionId),
      );
      const rows: ClassShareRow[] = shares.map((share) => {
        const document = share.docVersion.document;
        const current = document.currentVersion;
        return {
          id: share.id,
          documentId: document.id,
          documentCode: document.code,
          documentName: document.name,
          kind: document.kind,
          title: share.title,
          description: share.description,
          allowDownload: share.allowDownload,
          startsAt: share.startsAt,
          expiresAt: share.expiresAt,
          revokedAt: share.revokedAt,
          revokeReason: share.revokeReason,
          state: shareState(share, now),
          version: versionSummary(share.docVersion),
          currentNumber: current?.number ?? null,
          currentVersionId: current?.id ?? null,
          outdated: Boolean(
            current &&
            !share.revokedAt &&
            current.number > share.docVersion.number &&
            !liveVersionIds.has(current.id),
          ),
          lessons: share.lessonDocuments.map((row) => ({
            id: row.id,
            lessonId: row.lessonId,
            lessonCode: row.lesson.code,
            lessonTitle: row.lesson.title,
            lessonStartsAt: row.lesson.startsAt,
            lessonStatus: row.lesson.status,
          })),
          rowVersion: share.version,
        };
      });
      return { classId, classStatus: classroom.status, items: rows };
    },
  );
}

/** Lớp có thể chia sẻ (hộp thoại Chia sẻ): trạng thái, số học viên đang học, đã chia sẻ chưa. */
export async function listShareTargets(
  actor: M02Actor,
  rawInput: unknown = {},
) {
  const input = z
    .object({ versionId: libraryIdSchema.optional() })
    .parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const [classes, counts, shared] = await Promise.all([
        tx.classroom.findMany({
          where: {
            workspaceId,
            status: { in: ["ACTIVE", "DRAFT", "COMPLETED"] },
          },
          orderBy: [{ status: "asc" }, { code: "asc" }],
          select: { id: true, code: true, name: true, status: true },
        }),
        tx.membership.groupBy({
          by: ["classId"],
          where: { workspaceId, status: { in: ["ACTIVE", "PAUSED"] } },
          _count: { _all: true },
        }),
        input.versionId
          ? tx.documentShare.findMany({
              where: {
                workspaceId,
                versionId: input.versionId,
                revokedAt: null,
              },
              select: { id: true, classId: true },
            })
          : Promise.resolve([]),
      ]);
      const students = new Map(
        counts.map((row) => [row.classId, row._count._all]),
      );
      const sharedBy = new Map(shared.map((row) => [row.classId, row.id]));
      return classes.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        status: row.status,
        students: students.get(row.id) ?? 0,
        shareId: sharedBy.get(row.id) ?? null,
      }));
    },
  );
}
