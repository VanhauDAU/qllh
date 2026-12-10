import { createHash } from "node:crypto";
import type { createDatabaseClient } from "@qllh/database";
import {
  ALLOWED_EXTENSIONS,
  EMPTY_JOURNAL_DOC,
  formatJournalCode,
  type FormatGroup,
  type JournalDoc,
} from "@qllh/domain";

type Owner = ReturnType<typeof createDatabaseClient>;

/*
 * Dữ liệu tạm M04 cho test (không phải seed). Ghi bằng client owner (bỏ qua
 * RLS) để dựng trạng thái nhanh; lệnh nghiệp vụ trong test vẫn phải đi qua
 * service và ngữ cảnh RLS thật. Phần nền sở hữu file này (m04-phan-cong.md
 * mục 3): cần builder mới → ghi yêu cầu trong nhật ký.
 *
 * Đối tượng `READY` ở đây chỉ là hàng trong database (không có byte trên kho):
 * đủ cho test quyền/projection; test pipeline thật dùng RustFS.
 */

/**
 * Xóa dữ liệu M04 của workspace tạm. Bản nhật ký đã đăng bất biến và FK là
 * Restrict nên tắt trigger (kể cả trigger FK) trong transaction dọn này —
 * chỉ owner (superuser local/CI) làm được; không dùng ở mã ứng dụng.
 */
export async function cleanupM04(owner: Owner, workspaceIds: string[]) {
  if (workspaceIds.length === 0) return;
  await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    for (const table of [
      "CompletionMaterial",
      "JournalRevisionImage",
      "JournalAttachment",
      "JournalImage",
      "JournalPrivateNote",
      "Journal",
      "JournalRevision",
      "JournalTemplate",
      "LessonDocument",
      "DocumentShare",
      "DocumentPrivateNote",
      "Document",
      "DocumentVersion",
      "Folder",
      "UploadReservation",
    ])
      await tx.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE "workspaceId" = ANY($1)`,
        workspaceIds,
      );
    await tx.$executeRaw`DELETE FROM "MediaAsset" WHERE "workspaceId" = ANY(${workspaceIds})
      AND "purpose" IN ('DOCUMENT_FILE', 'DOCUMENT_THUMB', 'JOURNAL_IMAGE')`;
  });
}

const EXTENSION_BY_GROUP: Record<FormatGroup, string> = Object.fromEntries(
  Object.entries(ALLOWED_EXTENSIONS)
    .reverse()
    .map(([extension, rule]) => [rule.group, extension]),
) as Record<FormatGroup, string>;

/** Đối tượng M04 (mặc định tệp tài liệu PDF đã xác minh). */
export async function m04Asset(
  owner: Owner,
  input: {
    workspaceId: string;
    teacherId: string;
    purpose?: "DOCUMENT_FILE" | "JOURNAL_IMAGE";
    status?: "PENDING" | "UPLOADED" | "READY" | "REJECTED" | "TRASHED";
    group?: FormatGroup;
    bytes?: number;
  },
) {
  const group =
    input.group ?? (input.purpose === "JOURNAL_IMAGE" ? "IMAGE" : "PDF");
  const extension = EXTENSION_BY_GROUP[group];
  const status = input.status ?? "READY";
  const bytes = BigInt(input.bytes ?? 1000);
  const id = `it${createHash("sha1").update(`${Math.random()}${Date.now()}`).digest("hex").slice(0, 20)}`;
  return owner.mediaAsset.create({
    data: {
      id,
      workspaceId: input.workspaceId,
      purpose: input.purpose ?? "DOCUMENT_FILE",
      status,
      objectKey: `ws/${input.workspaceId}/o/${id}`,
      derivedObjectKey:
        status === "READY" ? `ws/${input.workspaceId}/r/${id}` : null,
      extension,
      declaredMime: ALLOWED_EXTENSIONS[extension]!.mime,
      detectedMime:
        status === "READY" ? ALLOWED_EXTENSIONS[extension]!.mime : null,
      expectedBytes: bytes,
      bytes: status === "READY" ? bytes : null,
      checksumSha256:
        status === "READY"
          ? createHash("sha256").update(id).digest("hex")
          : null,
      formatGroup: group,
      scanResult: status === "READY" ? "SKIPPED_SCAN_DISABLED" : null,
      readyAt: status === "READY" ? new Date() : null,
      trashedAt: status === "TRASHED" ? new Date() : null,
      createdById: input.teacherId,
    },
  });
}

/** Thư mục gốc của workspace (tạo nếu chưa có, như ensureLibraryRoot). */
export async function m04Root(
  owner: Owner,
  workspaceId: string,
  teacherId: string,
) {
  const existing = await owner.folder.findFirst({
    where: { workspaceId, isRoot: true },
  });
  if (existing) return existing;
  return owner.folder.create({
    data: {
      workspaceId,
      isRoot: true,
      name: "Tài liệu",
      normalizedName: "tài liệu",
      depth: 0,
      createdById: teacherId,
    },
  });
}

let documentSeq = 0;

/** Tài liệu tệp với phiên bản V1; phiên bản hiện tại khi đối tượng READY. */
export async function m04Document(
  owner: Owner,
  input: {
    workspaceId: string;
    teacherId: string;
    name?: string;
    folderId?: string;
    assetStatus?: "PENDING" | "READY" | "REJECTED";
    group?: FormatGroup;
  },
) {
  const folderId =
    input.folderId ??
    (await m04Root(owner, input.workspaceId, input.teacherId)).id;
  const asset = await m04Asset(owner, {
    workspaceId: input.workspaceId,
    teacherId: input.teacherId,
    status: input.assetStatus ?? "READY",
    group: input.group,
  });
  const n = ++documentSeq;
  const name = input.name ?? `Tài liệu ${n}`;
  // Dải mã riêng cho fixture (TL9xxxx) để không đụng mã service cấp (TL001…).
  const code = `TL9${String(n).padStart(4, "0")}`;
  const document = await owner.document.create({
    data: {
      workspaceId: input.workspaceId,
      folderId,
      code,
      kind: "FILE",
      name,
      normalizedName: name.toLowerCase(),
      searchText: name.toLowerCase(),
      createdById: input.teacherId,
    },
  });
  const version = await owner.documentVersion.create({
    data: {
      workspaceId: input.workspaceId,
      documentId: document.id,
      number: 1,
      assetId: asset.id,
      bytes: asset.expectedBytes,
      createdById: input.teacherId,
    },
  });
  if (asset.status === "READY")
    await owner.document.update({
      where: { id: document.id },
      data: { currentVersionId: version.id },
    });
  return { document, version, asset };
}

/** Chia sẻ một phiên bản cho lớp. */
export async function m04Share(
  owner: Owner,
  input: {
    workspaceId: string;
    teacherId: string;
    versionId: string;
    classId: string;
    startsAt?: Date;
    expiresAt?: Date | null;
    revoked?: boolean;
    allowDownload?: boolean;
  },
) {
  return owner.documentShare.create({
    data: {
      workspaceId: input.workspaceId,
      versionId: input.versionId,
      classId: input.classId,
      allowDownload: input.allowDownload ?? true,
      startsAt: input.startsAt ?? new Date(Date.now() - 60_000),
      expiresAt: input.expiresAt ?? null,
      revokedAt: input.revoked ? new Date() : null,
      revokeReason: input.revoked ? "Thử nghiệm" : null,
      revokedById: input.revoked ? input.teacherId : null,
      createdById: input.teacherId,
    },
  });
}

/**
 * Nhật ký của một buổi với một bản nội dung; `publish` thì bản đó là bản đăng.
 * `attachments`: phiên bản + chia sẻ gắn vào bản; `imageAssetIds`: ảnh nhật ký.
 */
export async function m04Journal(
  owner: Owner,
  input: {
    workspaceId: string;
    teacherId: string;
    classId: string;
    lessonId: string;
    title?: string;
    publish?: boolean;
    body?: JournalDoc;
    attachments?: Array<{ versionId: string; shareId: string | null }>;
    imageAssetIds?: string[];
  },
) {
  const [row] = await owner.$queryRaw<Array<{ seq: number }>>`
    UPDATE "Classroom" SET "nextJournalSeq" = "nextJournalSeq" + 1
    WHERE id = ${input.classId} RETURNING "nextJournalSeq" - 1 AS seq`;
  const journal = await owner.journal.create({
    data: {
      workspaceId: input.workspaceId,
      lessonId: input.lessonId,
      classId: input.classId,
      code: formatJournalCode(row!.seq),
      createdById: input.teacherId,
    },
  });
  const images = [];
  for (const assetId of input.imageAssetIds ?? [])
    images.push(
      await owner.journalImage.create({
        data: {
          workspaceId: input.workspaceId,
          journalId: journal.id,
          assetId,
          createdById: input.teacherId,
        },
      }),
    );
  const body: JournalDoc =
    input.body ??
    (images.length
      ? {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Nội dung buổi học" }],
            },
            ...images.map((image) => ({
              type: "image" as const,
              attrs: { imageId: image.id },
            })),
          ],
        }
      : EMPTY_JOURNAL_DOC);
  const revision = await owner.journalRevision.create({
    data: {
      workspaceId: input.workspaceId,
      journalId: journal.id,
      number: 1,
      title: input.title ?? "Bài 1",
      body,
      searchText: (input.title ?? "Bài 1").toLowerCase(),
      createdById: input.teacherId,
    },
  });
  for (const [position, attachment] of (input.attachments ?? []).entries())
    await owner.journalAttachment.create({
      data: {
        workspaceId: input.workspaceId,
        revisionId: revision.id,
        kind: "DOCUMENT",
        versionId: attachment.versionId,
        shareId: attachment.shareId,
        position,
      },
    });
  if (images.length)
    await owner.journalRevisionImage.createMany({
      data: images.map((image) => ({
        workspaceId: input.workspaceId,
        revisionId: revision.id,
        imageId: image.id,
      })),
    });
  if (input.publish) {
    await owner.journalRevision.update({
      where: { id: revision.id },
      data: { publishedAt: new Date(), publishedById: input.teacherId },
    });
    await owner.journal.update({
      where: { id: journal.id },
      data: {
        status: "PUBLISHED",
        publishedRevisionId: revision.id,
        everPublished: true,
        lastPublishedAt: new Date(),
      },
    });
  } else
    await owner.journal.update({
      where: { id: journal.id },
      data: { draftRevisionId: revision.id },
    });
  return {
    journal: await owner.journal.findUniqueOrThrow({
      where: { id: journal.id },
    }),
    revision,
    images,
  };
}
