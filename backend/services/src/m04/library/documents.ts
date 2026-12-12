/**
 * Tài liệu (thiết kế 8.8, `DOCUMENT-013–031`, `DOCUMENT-052–058`): danh sách,
 * tìm/lọc, chi tiết, liên kết ngoài, đổi tên/mô tả/nhãn/yêu thích, ghi chú nội
 * bộ, di chuyển, thùng rác/khôi phục/xóa vĩnh viễn, thống kê.
 */
import type { Prisma } from "@qllh/database";
import {
  DomainError,
  detectExternalProvider,
  documentTagsSchema,
  externalUrlSchema,
  formatGroupSchema,
  M04_EVENTS,
  M04_LIMITS,
  m04ReasonSchema,
  toSearchText,
  sanitizeFileName,
} from "@qllh/domain";
import { z } from "zod";
import type { M02Actor } from "../../m02/shared";
import {
  dbNow,
  ensureLibraryRoot,
  m04Error,
  nextDocumentCode,
  readM04Settings,
  teacherTransaction,
} from "../shared";
import { readUsage } from "../storage/quota";
import {
  markObjectsForPurge,
  purgeMarkedObjects,
  restoreObjects,
  trashObjects,
} from "../storage/lifecycle";
import {
  assertDocumentNameFree,
  documentNameFromFile,
  assertLibraryVersion,
  documentSearchText,
  libraryEvent,
  loadDocument,
  loadFolder,
  lockLibrary,
  normalizeName,
  suggestName,
  versionSelect,
  versionSummary,
  type Scope,
  type Tx,
  type VersionSummary,
  libraryIdSchema,
} from "./common";
import { assertDocumentCapacity } from "./file-hooks";
import { folderPath, folderSubtreeIds } from "./folders";
import {
  blockingUsage,
  protectedVersionIds,
  usageDetails,
  versionUsage,
  type VersionUsage,
} from "./usage";

const documentName = z.string().trim().min(1).max(M04_LIMITS.documentNameMax);
const description = z
  .string()
  .trim()
  .max(M04_LIMITS.documentDescriptionMax)
  .nullable()
  .optional();
const queryBoolean = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((value) => value === true || value === "true" || value === "1");

export const documentSorts = ["updated", "created", "name", "bytes"] as const;

const listSchema = z.object({
  folderId: libraryIdSchema.optional(),
  q: z.string().trim().max(100).optional(),
  format: z.union([formatGroupSchema, z.literal("LINK")]).optional(),
  tag: z.string().trim().min(1).max(M04_LIMITS.tagMax).optional(),
  classId: libraryIdSchema.optional(),
  shared: z.enum(["shared", "unshared"]).optional(),
  favorite: queryBoolean.optional(),
  /** Cả kho (hộp chọn tài liệu): không giới hạn ở thư mục gốc. */
  all: queryBoolean.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(documentSorts).default("updated"),
  dir: z.enum(["asc", "desc"]).optional(),
  cursor: z.string().max(20).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(M04_LIMITS.pageSizeMax)
    .default(M04_LIMITS.pageSizeDefault),
});

const linkSchema = z.object({
  folderId: libraryIdSchema.optional(),
  name: documentName.optional(),
  url: externalUrlSchema,
  description,
  tags: documentTagsSchema.optional(),
});

const updateSchema = z.object({
  expectedVersion: z.number().int().min(0),
  name: documentName.optional(),
  description,
  tags: documentTagsSchema.optional(),
  favorite: z.boolean().optional(),
  folderId: libraryIdSchema.optional(),
});

const noteSchema = z.object({
  body: z.string().trim().max(M04_LIMITS.documentNoteMax),
});

const restoreSchema = z.object({
  folderId: libraryIdSchema.optional(),
  name: documentName.optional(),
});

export type DocumentStatus = "READY" | "PROCESSING" | "ERROR";

export type DocumentRow = {
  id: string;
  code: string;
  name: string;
  kind: "FILE" | "LINK";
  folderId: string;
  description: string | null;
  tags: string[];
  favorite: boolean;
  status: DocumentStatus;
  current: VersionSummary | null;
  latest: VersionSummary | null;
  sharedClassCount: number;
  createdAt: Date;
  updatedAt: Date;
  version: number;
};

const rowInclude = {
  currentVersion: { select: versionSelect },
  versions: {
    where: { trashedAt: null },
    orderBy: { number: "desc" },
    take: 1,
    select: versionSelect,
  },
} satisfies Prisma.DocumentInclude;

type DocumentWithVersions = Prisma.DocumentGetPayload<{
  include: typeof rowInclude;
}>;

function documentStatus(
  current: VersionSummary | null,
  latest: VersionSummary | null,
): DocumentStatus {
  if (latest && latest.state === "PROCESSING") return "PROCESSING";
  if (latest && latest.state === "ERROR") return current ? "READY" : "ERROR";
  return current ? "READY" : "ERROR";
}

function toRow(
  row: DocumentWithVersions,
  sharedClassCount: number,
): DocumentRow {
  const current = row.currentVersion
    ? versionSummary(row.currentVersion)
    : null;
  const latest = row.versions[0] ? versionSummary(row.versions[0]) : null;
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    kind: row.kind,
    folderId: row.folderId,
    description: row.description,
    tags: row.tags,
    favorite: row.favorite,
    status: documentStatus(current, latest),
    current,
    latest,
    sharedClassCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

/** Số lớp đang có chia sẻ chưa thu hồi, chưa hết hạn cho từng tài liệu. */
async function sharedClassCounts(
  { tx, workspaceId }: Scope,
  documentIds: string[],
  now: Date,
) {
  if (!documentIds.length) return new Map<string, number>();
  const rows = await tx.documentShare.findMany({
    where: {
      workspaceId,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      docVersion: { documentId: { in: documentIds } },
    },
    select: { classId: true, docVersion: { select: { documentId: true } } },
  });
  const sets = new Map<string, Set<string>>();
  for (const row of rows) {
    const set = sets.get(row.docVersion.documentId) ?? new Set<string>();
    set.add(row.classId);
    sets.set(row.docVersion.documentId, set);
  }
  return new Map([...sets].map(([id, set]) => [id, set.size]));
}

function liveShareFilter(
  now: Date,
  classId?: string,
): Prisma.DocumentShareWhereInput {
  return {
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    ...(classId ? { classId } : {}),
  };
}

export async function listDocuments(actor: M02Actor, rawInput: unknown) {
  const input = listSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const now = await dbNow(tx);
      const searching = Boolean(input.q);
      const where: Prisma.DocumentWhereInput = {
        workspaceId,
        trashedAt: null,
        purgedAt: null,
      };
      if (input.folderId) {
        if (searching)
          where.folderId = {
            in: await folderSubtreeIds(scope, input.folderId),
          };
        else where.folderId = input.folderId;
      } else if (
        !searching &&
        !input.all &&
        !input.favorite &&
        !input.classId &&
        !input.shared &&
        !input.tag &&
        !input.format
      ) {
        where.folderId = await ensureLibraryRoot(tx, workspaceId, actor.id);
      }
      const and: Prisma.DocumentWhereInput[] = [];
      if (input.q)
        and.push({ searchText: { contains: toSearchText(input.q) } });
      if (input.format === "LINK") and.push({ kind: "LINK" });
      else if (input.format)
        and.push({ currentVersion: { asset: { formatGroup: input.format } } });
      if (input.tag) and.push({ tags: { has: input.tag } });
      if (input.favorite) and.push({ favorite: true });
      if (input.classId)
        and.push({
          versions: {
            some: { shares: { some: liveShareFilter(now, input.classId) } },
          },
        });
      if (input.shared === "shared")
        and.push({
          versions: { some: { shares: { some: liveShareFilter(now) } } },
        });
      if (input.shared === "unshared")
        and.push({
          versions: { none: { shares: { some: liveShareFilter(now) } } },
        });
      if (input.from) and.push({ updatedAt: { gte: input.from } });
      if (input.to) and.push({ updatedAt: { lte: input.to } });
      if (and.length) where.AND = and;

      const dir = input.dir ?? (input.sort === "name" ? "asc" : "desc");
      const orderBy: Prisma.DocumentOrderByWithRelationInput[] =
        input.sort === "name"
          ? [{ normalizedName: dir }]
          : input.sort === "created"
            ? [{ createdAt: dir }]
            : input.sort === "bytes"
              ? [{ currentVersion: { bytes: { sort: dir, nulls: "last" } } }]
              : [{ updatedAt: dir }];
      orderBy.push({ id: "asc" });
      const offset = input.cursor ? Number.parseInt(input.cursor, 10) || 0 : 0;
      const [rows, total] = await Promise.all([
        tx.document.findMany({
          where,
          orderBy,
          skip: offset,
          take: input.limit + 1,
          include: rowInclude,
        }),
        tx.document.count({ where }),
      ]);
      const page = rows.slice(0, input.limit);
      const counts = await sharedClassCounts(
        scope,
        page.map((row) => row.id),
        now,
      );
      return {
        items: page.map((row) => toRow(row, counts.get(row.id) ?? 0)),
        total,
        nextCursor:
          rows.length > input.limit ? String(offset + input.limit) : null,
      };
    },
  );
}

export type DocumentTodo =
  | { kind: "NOT_SHARED" }
  | {
      kind: "OUTDATED_SHARE";
      shareId: string;
      classId: string;
      className: string;
      versionNumber: number;
    }
  | {
      kind: "LATEST_FAILED";
      versionId: string;
      number: number;
      code: string | null;
    }
  | {
      kind: "PENDING_LESSON";
      lessonId: string;
      lessonCode: string;
      className: string;
    };

export type DocumentDetail = DocumentRow & {
  path: Array<{ id: string; name: string; isRoot: boolean }>;
  versions: Array<VersionSummary & { isCurrent: boolean; trashed: boolean }>;
  usage: VersionUsage;
  note: { body: string; version: number } | null;
  todos: DocumentTodo[];
  trashedAt: Date | null;
};

export async function getDocument(actor: M02Actor, documentId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const now = await dbNow(tx);
      const row = await tx.document.findFirst({
        where: { workspaceId, id: documentId, purgedAt: null },
        include: {
          ...rowInclude,
          privateNote: { select: { body: true, version: true } },
        },
      });
      if (!row) throw m04Error("DOCUMENT_NOT_FOUND");
      const versions = await tx.documentVersion.findMany({
        where: { workspaceId, documentId: row.id },
        orderBy: { number: "desc" },
        select: versionSelect,
      });
      const usage = await versionUsage(
        scope,
        versions.map((version) => version.id),
        { includeRevoked: true },
      );
      const counts = await sharedClassCounts(scope, [row.id], now);
      const base = toRow(row, counts.get(row.id) ?? 0);
      const summaries = versions.map((version) => ({
        ...versionSummary(version),
        isCurrent: version.id === row.currentVersionId,
        trashed: version.trashedAt !== null,
      }));
      const numberOf = new Map(
        summaries.map((version) => [version.id, version.number]),
      );
      const live = usage.shares.filter(
        (share) => share.state === "ACTIVE" || share.state === "SCHEDULED",
      );
      const todos: DocumentTodo[] = [];
      if (base.current && !live.length && !row.trashedAt)
        todos.push({ kind: "NOT_SHARED" });
      if (base.current)
        for (const share of live) {
          const number = numberOf.get(share.versionId) ?? 0;
          const newer = !live.some(
            (other) =>
              other.classId === share.classId &&
              other.versionId === base.current!.id,
          );
          if (number < base.current.number && newer)
            todos.push({
              kind: "OUTDATED_SHARE",
              shareId: share.id,
              classId: share.classId,
              className: share.className,
              versionNumber: number,
            });
        }
      if (base.latest?.state === "ERROR")
        todos.push({
          kind: "LATEST_FAILED",
          versionId: base.latest.id,
          number: base.latest.number,
          code: base.latest.rejectionCode,
        });
      for (const lesson of usage.lessons)
        if (lesson.pending)
          todos.push({
            kind: "PENDING_LESSON",
            lessonId: lesson.lessonId,
            lessonCode: lesson.lessonCode,
            className: lesson.className,
          });
      return {
        ...base,
        path: await folderPath(scope, row.folderId),
        versions: summaries,
        usage,
        note: row.privateNote,
        todos,
        trashedAt: row.trashedAt,
      } satisfies DocumentDetail;
    },
  );
}

/** Thêm liên kết ngoài (STORAGE-035–037): chỉ https, máy chủ không tải URL. */
export async function createLinkDocument(actor: M02Actor, rawInput: unknown) {
  const input = linkSchema.parse(rawInput);
  const detected = detectExternalProvider(input.url);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      await lockLibrary(tx, workspaceId);
      const folderId =
        input.folderId ?? (await ensureLibraryRoot(tx, workspaceId, actor.id));
      await loadFolder(scope, folderId);
      await assertDocumentCapacity(tx, workspaceId);
      const name = input.name ?? linkName(input.url);
      await assertDocumentNameFree(scope, folderId, name);
      const code = await nextDocumentCode(tx, workspaceId);
      const tags = input.tags ?? [];
      const document = await tx.document.create({
        data: {
          workspaceId,
          folderId,
          code,
          kind: "LINK",
          name,
          normalizedName: normalizeName(name),
          description: input.description || null,
          tags,
          searchText: documentSearchText({
            name,
            code,
            description: input.description,
            tags,
          }),
          createdById: actor.id,
        },
      });
      const version = await tx.documentVersion.create({
        data: {
          workspaceId,
          documentId: document.id,
          number: 1,
          externalUrl: input.url,
          externalProvider: detected.provider,
          createdById: actor.id,
        },
      });
      await tx.document.update({
        where: { id: document.id },
        data: { currentVersionId: version.id },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.documentCreated,
        targetType: "Document",
        targetId: document.id,
        payload: { folderId, kind: "LINK" },
      });
      return { id: document.id, versionId: version.id };
    },
  );
}

function linkName(url: string) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}${parsed.pathname === "/" ? "" : parsed.pathname}`.slice(
      0,
      M04_LIMITS.documentNameMax,
    );
  } catch {
    return url.slice(0, M04_LIMITS.documentNameMax);
  }
}

export async function updateDocument(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown,
) {
  const input = updateSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      await lockLibrary(tx, workspaceId);
      const document = await loadDocument(scope, documentId, {
        trashed: false,
      });
      assertLibraryVersion(document.version, input.expectedVersion);
      const name = input.name ?? document.name;
      const folderId = input.folderId ?? document.folderId;
      if (input.folderId) await loadFolder(scope, input.folderId);
      if (name !== document.name || folderId !== document.folderId)
        await assertDocumentNameFree(scope, folderId, name, document.id);
      const nextDescription =
        input.description === undefined
          ? document.description
          : input.description || null;
      const tags = input.tags ?? document.tags;
      const updated = await tx.document.update({
        where: { id: document.id },
        data: {
          name,
          normalizedName: normalizeName(name),
          description: nextDescription,
          tags,
          favorite: input.favorite ?? document.favorite,
          folderId,
          searchText: documentSearchText({
            name,
            code: document.code,
            description: nextDescription,
            tags,
          }),
          version: { increment: 1 },
        },
      });
      const moved = folderId !== document.folderId;
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: moved ? M04_EVENTS.documentMoved : M04_EVENTS.documentUpdated,
        targetType: "Document",
        targetId: document.id,
        before: moved ? { folderId: document.folderId } : undefined,
        after: moved ? { folderId } : undefined,
        dedupe: String(updated.version),
      });
      return { id: updated.id, version: updated.version };
    },
  );
}

/** Ghi chú nội bộ (`DOCUMENT-022`): chỉ giáo viên, không vào DTO học viên. */
export async function saveDocumentNote(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown,
) {
  const input = noteSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const document = await loadDocument({ tx, workspaceId }, documentId);
      if (!input.body) {
        await tx.documentPrivateNote.deleteMany({
          where: { workspaceId, documentId: document.id },
        });
        return { body: "", version: 0 };
      }
      const note = await tx.documentPrivateNote.upsert({
        where: { documentId: document.id },
        create: {
          workspaceId,
          documentId: document.id,
          body: input.body,
          updatedById: actor.id,
        },
        update: {
          body: input.body,
          updatedById: actor.id,
          version: { increment: 1 },
        },
      });
      return { body: note.body, version: note.version };
    },
  );
}

// ---------------------------------------------------------------------------
// Thùng rác (thiết kế 8.6)
// ---------------------------------------------------------------------------

async function documentAssetIds(
  { tx, workspaceId }: Scope,
  documentId: string,
) {
  const versions = await tx.documentVersion.findMany({
    where: { workspaceId, documentId },
    select: { id: true, assetId: true },
  });
  return versions;
}

/**
 * "Gỡ rồi xóa" trong hộp thoại vào thùng rác (8.6): giáo viên tick những nơi
 * đang dùng cần gỡ — thu hồi chia sẻ của lớp, gỡ khỏi buổi — và tài liệu vào
 * thùng rác trong cùng transaction. Còn nơi chặn (kể cả nhật ký đã đăng, phải
 * sửa ở nhật ký) thì `DOCUMENT_IN_USE` và không có gì thay đổi.
 */
const releaseSchema = z
  .object({
    shareIds: z.array(libraryIdSchema).max(200).default([]),
    lessonDocumentIds: z.array(libraryIdSchema).max(200).default([]),
    reason: m04ReasonSchema.optional(),
  })
  .refine((value) => !value.shareIds.length || value.reason, {
    path: ["reason"],
    message: "REASON_REQUIRED",
  });
const trashSchema = z.object({ release: releaseSchema.optional() });
type Release = z.infer<typeof releaseSchema>;

/** Thu hồi chia sẻ và gỡ khỏi buổi đã chọn, chỉ những mục thuộc tài liệu này. */
async function releaseUsage(
  scope: Scope,
  actor: M02Actor,
  versionIds: readonly string[],
  release: Release,
) {
  const { tx, workspaceId } = scope;
  const now = await dbNow(tx);
  const shares = release.shareIds.length
    ? await tx.documentShare.findMany({
        where: {
          workspaceId,
          id: { in: release.shareIds },
          versionId: { in: [...versionIds] },
          revokedAt: null,
        },
        select: { id: true, classId: true, versionId: true },
      })
    : [];
  for (const share of shares) {
    await tx.documentShare.update({
      where: { id: share.id },
      data: {
        revokedAt: now,
        revokeReason: release.reason!,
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
      reason: release.reason,
    });
  }
  const lessons = release.lessonDocumentIds.length
    ? await tx.lessonDocument.findMany({
        where: {
          workspaceId,
          id: { in: release.lessonDocumentIds },
          versionId: { in: [...versionIds] },
          removedAt: null,
        },
        select: {
          id: true,
          lessonId: true,
          lesson: { select: { classId: true } },
        },
      })
    : [];
  for (const row of lessons) {
    await tx.lessonDocument.update({
      where: { id: row.id },
      data: { removedAt: now, removedById: actor.id },
    });
    await libraryEvent(tx, {
      actor,
      workspaceId,
      event: M04_EVENTS.lessonDocumentRemoved,
      targetType: "Lesson",
      targetId: row.lessonId,
      payload: { classId: row.lesson.classId, lessonDocumentId: row.id },
    });
  }
}

async function trashDocumentIn(
  scope: Scope,
  actor: M02Actor,
  documentId: string,
  release?: Release,
) {
  const { tx, workspaceId } = scope;
  // Cùng khóa với công bố bài tập: không bỏ tệp đúng lúc đề đang lên lớp.
  await lockLibrary(tx, workspaceId);
  const document = await loadDocument(scope, documentId, { trashed: false });
  const versions = await documentAssetIds(scope, document.id);
  if (release)
    await releaseUsage(
      scope,
      actor,
      versions.map((row) => row.id),
      release,
    );
  const usage = blockingUsage(
    await versionUsage(
      scope,
      versions.map((row) => row.id),
    ),
  );
  if (usage.blocked) throw m04Error("DOCUMENT_IN_USE", usageDetails(usage));
  const now = await dbNow(tx);
  await tx.document.update({
    where: { id: document.id },
    data: {
      trashedAt: now,
      trashedFromFolderId: document.folderId,
      version: { increment: 1 },
    },
  });
  await trashObjects(
    tx,
    workspaceId,
    versions
      .map((row) => row.assetId)
      .filter((id): id is string => Boolean(id)),
  );
  await libraryEvent(tx, {
    actor,
    workspaceId,
    event: M04_EVENTS.documentTrashed,
    targetType: "Document",
    targetId: document.id,
  });
  return { id: document.id };
}

export async function trashDocument(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown = {},
) {
  const input = trashSchema.parse(rawInput ?? {});
  return teacherTransaction(actor, { write: true }, (scope) =>
    trashDocumentIn(scope, actor, documentId, input.release),
  );
}

/**
 * Khôi phục (8.6): về thư mục cũ nếu còn, không thì root hoặc thư mục chọn.
 * Trùng tên thì `NAME_CONFLICT` kèm gợi ý để client hỏi tên mới. Không tự
 * khôi phục chia sẻ hay liên kết buổi (`DATA-003`).
 */
export async function restoreDocument(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown = {},
) {
  const input = restoreSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      await lockLibrary(tx, workspaceId);
      const document = await loadDocument(scope, documentId, { trashed: true });
      let folderId = input.folderId;
      if (folderId) await loadFolder(scope, folderId);
      else {
        const previous = document.trashedFromFolderId
          ? await tx.folder.findFirst({
              where: {
                workspaceId,
                id: document.trashedFromFolderId,
                trashedAt: null,
              },
              select: { id: true },
            })
          : null;
        folderId =
          previous?.id ?? (await ensureLibraryRoot(tx, workspaceId, actor.id));
      }
      const name = input.name ?? document.name;
      await assertDocumentNameFree(scope, folderId, name, document.id);
      await assertDocumentCapacity(tx, workspaceId, 0);
      const versions = await documentAssetIds(scope, document.id);
      await restoreObjects(
        tx,
        workspaceId,
        versions
          .map((row) => row.assetId)
          .filter((id): id is string => Boolean(id)),
      );
      const updated = await tx.document.update({
        where: { id: document.id },
        data: {
          trashedAt: null,
          trashedFromFolderId: null,
          folderId,
          name,
          normalizedName: normalizeName(name),
          searchText: documentSearchText({ ...document, name }),
          version: { increment: 1 },
        },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.documentRestored,
        targetType: "Document",
        targetId: document.id,
        after: { folderId },
      });
      return { id: updated.id, folderId, version: updated.version };
    },
  );
}

/**
 * Xóa vĩnh viễn trong transaction (giáo viên hoặc worker): ẩn tài liệu khỏi kho
 * (`purgedAt`), đánh dấu object để xóa — trừ phiên bản từng được đăng trong
 * nhật ký hay thuộc tư liệu lúc kết thúc lớp (STORAGE-044). Trả byte sẽ giải phóng.
 */
export async function purgeDocumentIn(
  scope: Scope,
  actor: Pick<M02Actor, "id" | "requestId">,
  documentId: string,
) {
  const { tx, workspaceId } = scope;
  const document = await tx.document.findFirst({
    where: {
      workspaceId,
      id: documentId,
      purgedAt: null,
      trashedAt: { not: null },
    },
    select: { id: true },
  });
  if (!document) throw m04Error("DOCUMENT_NOT_FOUND");
  const versions = await tx.documentVersion.findMany({
    where: { workspaceId, documentId: document.id },
    select: {
      id: true,
      assetId: true,
      asset: { select: { bytes: true, status: true } },
    },
  });
  const keep = await protectedVersionIds(
    scope,
    versions.map((row) => row.id),
  );
  const purgeable = versions.filter((row) => row.assetId && !keep.has(row.id));
  const now = await dbNow(tx);
  await tx.documentVersion.updateMany({
    where: { workspaceId, documentId: document.id, trashedAt: null },
    data: { trashedAt: now },
  });
  await tx.document.update({
    where: { id: document.id },
    data: { purgedAt: now, version: { increment: 1 } },
  });
  await markObjectsForPurge(
    tx,
    workspaceId,
    purgeable.map((row) => row.assetId!),
  );
  const freedBytes = purgeable.reduce(
    (sum, row) => sum + Number(row.asset?.bytes ?? 0),
    0,
  );
  await libraryEvent(tx, {
    actor,
    workspaceId,
    event: M04_EVENTS.documentPurged,
    targetType: "Document",
    targetId: document.id,
    payload: { freedBytes },
  });
  return { id: document.id, freedBytes, kept: keep.size };
}

export async function purgeDocument(actor: M02Actor, documentId: string) {
  const result = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await tx.documentPrivateNote.deleteMany({
        where: { workspaceId, documentId },
      });
      return {
        workspaceId,
        ...(await purgeDocumentIn({ tx, workspaceId }, actor, documentId)),
      };
    },
  );
  await purgeMarkedObjects(result.workspaceId, actor.requestId).catch(
    () => undefined,
  );
  return { id: result.id, freedBytes: result.freedBytes, kept: result.kept };
}

export async function listTrash(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const settings = await readM04Settings(tx, [
        "storage.trash_retention_days",
      ]);
      const now = await dbNow(tx);
      const rows = await tx.document.findMany({
        where: { workspaceId, trashedAt: { not: null }, purgedAt: null },
        orderBy: { trashedAt: "desc" },
        include: {
          ...rowInclude,
          versions: { select: { asset: { select: { bytes: true } } } },
        },
        take: 500,
      });
      const retention = settings["storage.trash_retention_days"];
      return {
        retentionDays: retention,
        items: rows.map((row) => {
          const elapsed = Math.floor(
            (now.getTime() - row.trashedAt!.getTime()) / 86_400_000,
          );
          return {
            id: row.id,
            code: row.code,
            name: row.name,
            kind: row.kind,
            group: row.currentVersion
              ? versionSummary(row.currentVersion).group
              : null,
            trashedAt: row.trashedAt!,
            daysLeft: Math.max(0, retention - elapsed),
            bytes: row.versions.reduce(
              (sum, version) => sum + Number(version.asset?.bytes ?? 0),
              0,
            ),
            versionCount: row.versions.length,
          };
        }),
      };
    },
  );
}

/** Thùng rác quá hạn (worker hằng ngày, ngữ cảnh SYSTEM của workspace). */
export async function purgeExpiredTrashIn(
  tx: Tx,
  workspaceId: string,
  requestId: string,
) {
  const settings = await readM04Settings(tx, ["storage.trash_retention_days"]);
  const now = await dbNow(tx);
  const cutoff = new Date(
    now.getTime() - settings["storage.trash_retention_days"] * 86_400_000,
  );
  const rows = await tx.document.findMany({
    where: { workspaceId, purgedAt: null, trashedAt: { lte: cutoff } },
    select: { id: true },
    take: 200,
  });
  for (const row of rows)
    await purgeDocumentIn({ tx, workspaceId }, { id: "", requestId }, row.id);
  return rows.length;
}

// ---------------------------------------------------------------------------
// Hàng loạt (`DOCUMENT-054`): kết quả theo từng mục
// ---------------------------------------------------------------------------

const bulkSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("move"),
    documentIds: z.array(libraryIdSchema).min(1).max(M04_LIMITS.bulkMax),
    folderId: libraryIdSchema,
  }),
  z.object({
    action: z.enum(["favorite", "unfavorite", "trash", "restore", "purge"]),
    documentIds: z.array(libraryIdSchema).min(1).max(M04_LIMITS.bulkMax),
  }),
  z.object({
    action: z.enum(["tag", "untag"]),
    documentIds: z.array(libraryIdSchema).min(1).max(M04_LIMITS.bulkMax),
    tag: z.string().trim().min(1).max(M04_LIMITS.tagMax),
  }),
]);

export type BulkResult = {
  id: string;
  ok: boolean;
  code?: string;
  details?: Record<string, unknown>;
};

export async function bulkDocuments(actor: M02Actor, rawInput: unknown) {
  const input = bulkSchema.parse(rawInput);
  const results: BulkResult[] = [];
  for (const id of [...new Set(input.documentIds)]) {
    try {
      if (input.action === "trash") await trashDocument(actor, id);
      else if (input.action === "restore") await restoreDocument(actor, id);
      else if (input.action === "purge") await purgeDocument(actor, id);
      else
        await teacherTransaction(
          actor,
          { write: true },
          async ({ tx, workspaceId }) => {
            const scope = { tx, workspaceId };
            const document = await loadDocument(scope, id, { trashed: false });
            let tags = document.tags;
            let folderId = document.folderId;
            if (input.action === "move") {
              await lockLibrary(tx, workspaceId);
              await loadFolder(scope, input.folderId);
              folderId = input.folderId;
              if (folderId === document.folderId) return;
              await assertDocumentNameFree(
                scope,
                folderId,
                document.name,
                document.id,
              );
            }
            if (input.action === "tag") {
              if (
                tags.some(
                  (tag) => normalizeName(tag) === normalizeName(input.tag),
                )
              )
                return;
              if (tags.length >= M04_LIMITS.tagsMax)
                throw m04Error("LIBRARY_LIMIT_REACHED", {
                  kind: "TAGS",
                  limit: M04_LIMITS.tagsMax,
                });
              tags = [...tags, input.tag];
            }
            if (input.action === "untag")
              tags = tags.filter(
                (tag) => normalizeName(tag) !== normalizeName(input.tag),
              );
            const updated = await tx.document.update({
              where: { id: document.id },
              data: {
                tags,
                folderId,
                favorite:
                  input.action === "favorite"
                    ? true
                    : input.action === "unfavorite"
                      ? false
                      : document.favorite,
                searchText: documentSearchText({ ...document, tags }),
                version: { increment: 1 },
              },
            });
            await libraryEvent(tx, {
              actor,
              workspaceId,
              event:
                input.action === "move"
                  ? M04_EVENTS.documentMoved
                  : M04_EVENTS.documentUpdated,
              targetType: "Document",
              targetId: document.id,
              dedupe: String(updated.version),
            });
          },
        );
      results.push({ id, ok: true });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      const { code, details } = error;
      results.push({ id, ok: false, code, details });
    }
  }
  return {
    results,
    succeeded: results.filter((row) => row.ok).length,
    failed: results.filter((row) => !row.ok).length,
  };
}

// ---------------------------------------------------------------------------
// Thống kê (`DOCUMENT-058`)
// ---------------------------------------------------------------------------

export async function libraryStats(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const live = { workspaceId, trashedAt: null, purgedAt: null } as const;
      const usage = await readUsage(tx, workspaceId);
      const [folders, documents, versions, shared, trashed, bytes] =
        await Promise.all([
          tx.folder.count({
            where: { workspaceId, trashedAt: null, isRoot: false },
          }),
          tx.document.count({ where: live }),
          tx.documentVersion.count({
            where: { workspaceId, trashedAt: null, document: live },
          }),
          tx.document.count({
            where: {
              ...live,
              versions: { some: { shares: { some: liveShareFilter(now) } } },
            },
          }),
          tx.document.count({
            where: { workspaceId, trashedAt: { not: null }, purgedAt: null },
          }),
          tx.mediaAsset.aggregate({
            where: {
              workspaceId,
              purpose: "DOCUMENT_FILE",
              status: { in: ["READY", "TRASHED"] },
            },
            _sum: { bytes: true },
          }),
        ]);
      return {
        folders,
        documents,
        versions,
        shared,
        unshared: documents - shared,
        trashed,
        bytes: Number(bytes._sum.bytes ?? 0),
        usage: usage
          ? {
              usedBytes: Number(usage.readyBytes),
              reservedBytes: Number(usage.reservedBytes),
              limitBytes: Number(usage.limitBytes),
              // Bài nộp và tệp chữa nằm chung dung lượng (M05, F-06).
              submissionBytes: Number(usage.submissionBytes),
            }
          : null,
      };
    },
  );
}

export { suggestName };

const nameCheckSchema = z.object({
  folderId: libraryIdSchema.optional(),
  names: z.array(z.string().trim().min(1).max(255)).min(1).max(50),
});

/**
 * Trùng tên trước khi tải lên (`DOCUMENT-016`): client hỏi "Tạo phiên bản
 * mới / Lưu tên khác / Bỏ qua". Máy chủ vẫn kiểm tra lại khi xin URL.
 */
export async function checkDocumentNames(actor: M02Actor, rawInput: unknown) {
  const input = nameCheckSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const folderId =
        input.folderId ?? (await ensureLibraryRoot(tx, workspaceId, actor.id));
      await loadFolder(scope, folderId);
      const conflicts = [];
      for (const fileName of input.names) {
        const name = documentNameFromFile(sanitizeFileName(fileName));
        const existing = await tx.document.findFirst({
          where: {
            workspaceId,
            folderId,
            normalizedName: normalizeName(name),
            trashedAt: null,
            purgedAt: null,
          },
          select: { id: true, code: true, name: true, kind: true },
        });
        if (existing)
          conflicts.push({
            fileName,
            documentId: existing.id,
            code: existing.code,
            name: existing.name,
            kind: existing.kind,
            suggestion: await suggestName(scope, folderId, name),
          });
      }
      return { folderId, conflicts };
    },
  );
}
