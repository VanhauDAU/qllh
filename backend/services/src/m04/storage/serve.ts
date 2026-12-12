/**
 * Phục vụ byte đối tượng `READY` (thiết kế 8.4, AT-020). Route chỉ chuyển
 * kết quả này thành `Response`; không bao giờ trả key/URL ký cho xem trước.
 */
import type { Readable } from "node:stream";
import { isPreviewable, M04_LIMITS, type FormatGroup } from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import type { M01Actor } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import {
  m04Error,
  m04SystemWorkspaceTransaction,
  memberAccess,
  memberCanReadObject,
  readM04Settings,
  studentReadTransaction,
  teacherTransaction,
} from "../shared";
import { contentDisposition, getObject, s3Status, signDownload } from "./s3";

export type ServeMode = "inline" | "attachment";

export type ServedObject =
  | {
      kind: "stream";
      status: 200 | 206;
      headers: Record<string, string>;
      body: Readable;
    }
  | { kind: "redirect"; url: string; headers: Record<string, string> }
  | { kind: "empty"; status: 416; headers: Record<string, string> };

type ServableAsset = {
  id: string;
  status: string;
  purpose: string;
  objectKey: string;
  derivedObjectKey: string | null;
  detectedMime: string | null;
  bytes: bigint | null;
  formatGroup: FormatGroup | null;
  originalName: string | null;
  extension: string;
};

const ASSET_SELECT = {
  id: true,
  status: true,
  purpose: true,
  objectKey: true,
  derivedObjectKey: true,
  detectedMime: true,
  bytes: true,
  formatGroup: true,
  originalName: true,
  extension: true,
} as const;

/**
 * Header an toàn chung. `frame-ancestors 'self'` để khung xem trước PDF/ảnh
 * trong ứng dụng hoạt động (header toàn site đặt `X-Frame-Options: DENY`).
 */
export function safeHeaders(): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "sandbox; default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'",
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "SAMEORIGIN",
  };
}

/** Một khoảng `bytes=` đơn; dạng khác bỏ qua (trả toàn bộ). */
export function parseRange(header: string | null) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  return header.trim();
}

function displayName(asset: ServableAsset) {
  const base = asset.originalName?.trim() || `tep-${asset.id}`;
  return base.toLowerCase().endsWith(`.${asset.extension}`)
    ? base
    : `${base}.${asset.extension}`;
}

async function deliver(
  asset: ServableAsset,
  options: {
    mode: ServeMode;
    range: string | null;
    canDownload: boolean;
    signedUrlSeconds: number;
  },
): Promise<ServedObject> {
  if (
    asset.status !== "READY" ||
    !asset.derivedObjectKey ||
    !asset.detectedMime ||
    !asset.formatGroup
  )
    throw m04Error("OBJECT_NOT_READY");
  const previewable = isPreviewable(asset.formatGroup);
  // Nhóm không xem trước được luôn tải xuống. Office/CSV phục vụ `inline` chỉ
  // để giao diện đọc byte và tự vẽ lại; trình duyệt không tự hiển thị chúng
  // (MIME Office + `CSP: sandbox` + `nosniff`).
  const mode: ServeMode = previewable ? options.mode : "attachment";
  if (mode === "attachment" && !options.canDownload)
    throw m04Error(previewable ? "SHARE_NOT_ALLOWED" : "PREVIEW_UNSUPPORTED");
  const name = displayName(asset);
  const size = Number(asset.bytes ?? 0n);
  const headers = safeHeaders();

  if (mode === "attachment" && size > M04_LIMITS.streamDownloadMaxBytes) {
    return {
      kind: "redirect",
      headers,
      url: await signDownload({
        key: asset.derivedObjectKey,
        fileName: name,
        contentType: asset.detectedMime,
        expiresIn: options.signedUrlSeconds,
      }),
    };
  }

  const range = mode === "inline" ? options.range : null;
  try {
    const object = await getObject(asset.derivedObjectKey, range ?? undefined);
    return {
      kind: "stream",
      status: range && object.contentRange ? 206 : 200,
      body: object.body,
      headers: {
        ...headers,
        "Content-Type": asset.detectedMime,
        "Content-Length": String(object.contentLength),
        "Content-Disposition": contentDisposition(mode, name),
        "Accept-Ranges": "bytes",
        ...(object.contentRange
          ? { "Content-Range": object.contentRange }
          : {}),
      },
    };
  } catch (error) {
    if (s3Status(error) === 416)
      return {
        kind: "empty",
        status: 416,
        headers: { ...headers, "Content-Range": `bytes */${size}` },
      };
    if (s3Status(error) === 404)
      throw m04Error("FILE_NOT_FOUND", undefined, 404);
    throw error;
  }
}

async function loadServable(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  assetId: string,
) {
  const row = await tx.mediaAsset.findFirst({
    where: { id: assetId, workspaceId, deletedAt: null },
    select: ASSET_SELECT,
  });
  if (!row) throw m04Error("FILE_NOT_FOUND", undefined, 404);
  // Ảnh thu nhỏ được máy chủ tự tạo thẳng vào vùng đã xác minh: key gốc chính
  // là key phục vụ. Bản ghi cũ chưa có `derivedObjectKey` thì dùng key gốc
  // (chỉ với DOCUMENT_THUMB; tệp tải lên khác chưa xác minh không bao giờ đọc
  // từ key gốc).
  const asset =
    row.purpose === "DOCUMENT_THUMB" && !row.derivedObjectKey
      ? { ...row, derivedObjectKey: row.objectKey }
      : row;
  const settings = await readM04Settings(tx, ["storage.signed_url_seconds"]);
  return {
    asset: asset as ServableAsset,
    signedUrlSeconds: settings["storage.signed_url_seconds"],
  };
}

/**
 * Giáo viên (chủ workspace) xem/tải mọi đối tượng `READY` của workspace, trừ
 * tệp bài nộp còn trong nháp của học viên (ASSIGNMENT-009): RLS chỉ cho thấy
 * `SubmissionFile` của lần đã nộp, không thấy thì coi như không tồn tại.
 */
export async function serveTeacherObject(
  actor: M02Actor,
  assetId: string,
  options: { mode: ServeMode; range: string | null },
) {
  const found = await teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const servable = await loadServable(tx, workspaceId, assetId);
      if (
        servable.asset.purpose === "SUBMISSION_FILE" &&
        !(await tx.submissionFile.findFirst({
          where: { workspaceId, assetId },
          select: { id: true },
        }))
      )
        throw m04Error("FILE_NOT_FOUND", undefined, 404);
      return servable;
    },
  );
  return deliver(found.asset, {
    ...options,
    canDownload: true,
    signedUrlSeconds: found.signedUrlSeconds,
  });
}

/**
 * Học viên: kiểm `member_can_read_object` rồi đọc siêu dữ liệu ở ngữ cảnh
 * SYSTEM của workspace (MediaAsset không mở cho học viên, M04-D08).
 * `allowDownload` do route nghiệp vụ (chia sẻ/nhật ký) quyết định.
 */
export async function serveMemberObject(
  actor: M01Actor,
  input: { membershipId: string; assetId: string; allowDownload: boolean },
  options: { mode: ServeMode; range: string | null },
) {
  const access = await studentReadTransaction(actor, async (tx) => {
    const member = await memberAccess(tx, input.membershipId);
    if (!member || member.mode === "NONE") return null;
    if (!(await memberCanReadObject(tx, input.assetId, input.membershipId)))
      return null;
    return member;
  });
  if (!access) throw m04Error("FILE_NOT_FOUND", undefined, 404);
  return serveGrantedObject(
    {
      workspaceId: access.workspaceId,
      assetId: input.assetId,
      requestId: actor.requestId,
    },
    { ...options, canDownload: input.allowDownload },
  );
}

/**
 * Phục vụ đối tượng mà NGƯỜI GỌI ĐÃ KIỂM QUYỀN (chia sẻ M04, bài tập M05): đọc
 * siêu dữ liệu ở ngữ cảnh SYSTEM. Không gọi trực tiếp từ route.
 */
export async function serveGrantedObject(
  input: { workspaceId: string; assetId: string; requestId: string },
  options: { mode: ServeMode; range: string | null; canDownload: boolean },
) {
  const found = await m04SystemWorkspaceTransaction(
    input.workspaceId,
    input.requestId,
    (tx) => loadServable(tx, input.workspaceId, input.assetId),
  );
  return deliver(found.asset, {
    ...options,
    signedUrlSeconds: found.signedUrlSeconds,
  });
}
