/**
 * Phần dùng chung của kho tài liệu (thiết kế M04 mục 8.8–8.9). Mọi hàm nhận
 * `scope = { tx, workspaceId }` lấy từ `teacherTransaction`; quyền giáo viên
 * (chủ workspace) đã được transaction kiểm tra.
 */
import type { Prisma } from "@qllh/database";
import { z } from "zod";
import {
  M04_LIMITS,
  normalizeName,
  storageDisplayStatus,
  toSearchText,
  type FormatGroup,
  type M04Event,
  type MediaStatus,
} from "@qllh/domain";
import type { M02Actor } from "../../m02/shared";
import { writeAudit, writeOutbox } from "../../m01/shared";
import { m04Error } from "../shared";

export type Tx = Prisma.TransactionClient;

/** ID trong kho (root có dạng `root_<workspaceId>`, dài hơn `m04IdSchema`). */
export const libraryIdSchema = z.string().min(1).max(64);
export type Scope = { tx: Tx; workspaceId: string };

/** Tên tài liệu từ tên tệp: bỏ phần mở rộng, giữ nguyên chữ người dùng đặt. */
export function documentNameFromFile(fileName: string) {
  const dot = fileName.lastIndexOf(".");
  const base = (dot > 0 ? fileName.slice(0, dot) : fileName).trim();
  return (base || fileName).slice(0, M04_LIMITS.documentNameMax);
}

export function documentSearchText(input: {
  name: string;
  code: string;
  description?: string | null;
  tags?: readonly string[];
}) {
  return toSearchText(
    input.name,
    input.code,
    input.description,
    ...(input.tags ?? []),
  ).slice(0, 6000);
}

export { normalizeName };

export function assertLibraryVersion(
  current: number,
  expected: number | undefined,
) {
  if (expected !== undefined && current !== expected)
    throw m04Error("STALE_VERSION", { currentVersion: current });
}

/**
 * Khóa cấu trúc kho của workspace tới hết transaction: kiểm tra trùng tên tài
 * liệu (không có unique index vì tài liệu trong thùng rác được trùng) và đếm
 * giới hạn không bị hai request chạy đua vượt qua.
 */
export async function lockLibrary(tx: Tx, workspaceId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`m04.library:${workspaceId}`}))`;
}

export async function loadFolder({ tx, workspaceId }: Scope, folderId: string) {
  const folder = await tx.folder.findFirst({
    where: { workspaceId, id: folderId, trashedAt: null },
  });
  if (!folder) throw m04Error("FOLDER_NOT_FOUND");
  return folder;
}

export async function loadDocument(
  { tx, workspaceId }: Scope,
  documentId: string,
  options: { trashed?: boolean } = {},
) {
  const document = await tx.document.findFirst({
    where: {
      workspaceId,
      id: documentId,
      purgedAt: null,
      ...(options.trashed === undefined
        ? {}
        : { trashedAt: options.trashed ? { not: null } : null }),
    },
  });
  if (!document) throw m04Error("DOCUMENT_NOT_FOUND");
  return document;
}

/** Tài liệu khác (chưa vào thùng rác) cùng thư mục trùng tên → `NAME_CONFLICT`. */
export async function assertDocumentNameFree(
  { tx, workspaceId }: Scope,
  folderId: string,
  name: string,
  exceptId?: string,
) {
  const existing = await tx.document.findFirst({
    where: {
      workspaceId,
      folderId,
      normalizedName: normalizeName(name),
      trashedAt: null,
      purgedAt: null,
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { id: true, code: true, name: true, kind: true },
  });
  if (existing)
    throw m04Error("NAME_CONFLICT", {
      documentId: existing.id,
      code: existing.code,
      name: existing.name,
      kind: existing.kind,
      suggestion: await suggestName({ tx, workspaceId }, folderId, name),
    });
}

/** Gợi ý `Tên (2)`, `Tên (3)`… chưa dùng trong thư mục. */
export async function suggestName(
  { tx, workspaceId }: Scope,
  folderId: string,
  name: string,
) {
  const base = name.replace(/\s\(\d+\)$/, "");
  const rows = await tx.document.findMany({
    where: {
      workspaceId,
      folderId,
      trashedAt: null,
      purgedAt: null,
      normalizedName: { startsWith: normalizeName(base) },
    },
    select: { normalizedName: true },
  });
  const taken = new Set(rows.map((row) => row.normalizedName));
  for (let n = 2; n < 1000; n += 1) {
    const candidate = `${base.slice(0, M04_LIMITS.documentNameMax - 6)} (${n})`;
    if (!taken.has(normalizeName(candidate))) return candidate;
  }
  return base;
}

/** Audit + outbox của một thao tác kho (payload chỉ có ID). */
export async function libraryEvent(
  tx: Tx,
  input: {
    actor: Pick<M02Actor, "id" | "requestId">;
    workspaceId: string;
    event: M04Event;
    targetType: string;
    targetId: string;
    payload?: Record<string, unknown>;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    reason?: string;
    dedupe?: string;
  },
) {
  await writeAudit(tx, {
    actorId: input.actor.id,
    action: input.event,
    targetType: input.targetType,
    targetId: input.targetId,
    workspaceId: input.workspaceId,
    before: input.before,
    after: input.after,
    reason: input.reason,
    requestId: input.actor.requestId,
  });
  await writeOutbox(tx, {
    type: input.event,
    dedupeKey: `${input.event}:${input.targetId}:${input.dedupe ?? input.actor.requestId}`,
    payload: {
      workspaceId: input.workspaceId,
      targetId: input.targetId,
      ...input.payload,
    },
  });
}

/** Trạng thái hiển thị của một phiên bản (liên kết luôn sẵn sàng). */
export type VersionState = "READY" | "PROCESSING" | "ERROR" | "TRASHED";

export function versionState(version: {
  externalUrl: string | null;
  trashedAt: Date | null;
  asset: { status: MediaStatus; nextAttemptAt?: Date | null } | null;
}): VersionState {
  if (version.trashedAt) return "TRASHED";
  if (version.externalUrl) return "READY";
  if (!version.asset) return "ERROR";
  const display = storageDisplayStatus(version.asset.status);
  if (display === "READY" || display === "TRASHED") return "READY";
  if (display === "REJECTED") return "ERROR";
  return "PROCESSING";
}

export type VersionSummary = {
  id: string;
  number: number;
  state: VersionState;
  group: FormatGroup | "LINK" | null;
  bytes: number | null;
  assetId: string | null;
  thumbAssetId: string | null;
  extension: string | null;
  externalUrl: string | null;
  externalProvider: "YOUTUBE" | "DRIVE" | "OTHER" | null;
  rejectionCode: string | null;
  changeNote: string | null;
  createdAt: Date;
};

/** Phần `select` của Prisma để dựng `VersionSummary`. */
export const versionSelect = {
  id: true,
  number: true,
  externalUrl: true,
  externalProvider: true,
  changeNote: true,
  bytes: true,
  trashedAt: true,
  createdAt: true,
  assetId: true,
  asset: {
    select: {
      status: true,
      formatGroup: true,
      bytes: true,
      expectedBytes: true,
      extension: true,
      rejectionCode: true,
      derived: {
        where: {
          purpose: "DOCUMENT_THUMB",
          status: { in: ["READY", "TRASHED"] },
        },
        select: { id: true },
        take: 1,
      },
    },
  },
} satisfies Prisma.DocumentVersionSelect;

type VersionRow = Prisma.DocumentVersionGetPayload<{
  select: typeof versionSelect;
}>;

export function versionSummary(row: VersionRow): VersionSummary {
  const asset = row.asset;
  const bytes = row.bytes ?? asset?.bytes ?? asset?.expectedBytes ?? null;
  return {
    id: row.id,
    number: row.number,
    state: versionState({ ...row, asset }),
    group: row.externalUrl ? "LINK" : (asset?.formatGroup ?? null),
    bytes: bytes === null ? null : Number(bytes),
    assetId: row.assetId,
    thumbAssetId: asset?.derived[0]?.id ?? null,
    extension: asset?.extension ?? null,
    externalUrl: row.externalUrl,
    externalProvider: row.externalProvider,
    rejectionCode: asset?.rejectionCode ?? null,
    changeNote: row.changeNote,
    createdAt: row.createdAt,
  };
}
