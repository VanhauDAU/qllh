/**
 * Móc theo mục đích khi đối tượng đổi trạng thái trong transaction xác minh
 * (thiết kế 8.3 bước 6–7). Kho tài liệu đăng ký `DOCUMENT_FILE` để chuyển
 * `currentVersionId` khi phiên bản mới `READY` (DOCUMENT-027). Móc chạy trong
 * ngữ cảnh SYSTEM của workspace; không gọi S3.
 */
import type { Prisma } from "@qllh/database";
import type { MediaPurpose, UploadContext } from "@qllh/domain";

export type ObjectHookContext = {
  workspaceId: string;
  assetId: string;
  purpose: MediaPurpose;
  uploaderId: string | null;
  requestId: string;
};

export type ReservedContext = ObjectHookContext & {
  /** Tên tệp đã làm sạch (dùng làm tên tài liệu). */
  name: string;
  extension: string;
  bytes: number;
  context: UploadContext;
};

export type ObjectHooks = {
  /**
   * Trong transaction giữ chỗ của người tải (8.1; giáo viên, hoặc học viên với
   * `SUBMISSION_FILE`), ngay sau khi tạo `MediaAsset`: kho tài liệu tạo tài
   * liệu/phiên bản "Đang xử lý".
   */
  onReserved?: (
    tx: Prisma.TransactionClient,
    ctx: ReservedContext,
  ) => Promise<void>;
  /** Lượt tải bị hủy hoặc hết hạn trước khi hoàn tất: dọn phần đã tạo ở `onReserved`. */
  onCancelled?: (
    tx: Prisma.TransactionClient,
    ctx: ObjectHookContext,
  ) => Promise<void>;
  onReady?: (
    tx: Prisma.TransactionClient,
    ctx: ObjectHookContext,
  ) => Promise<void>;
  onRejected?: (
    tx: Prisma.TransactionClient,
    ctx: ObjectHookContext & { code: string },
  ) => Promise<void>;
};

const hooks = new Map<MediaPurpose, ObjectHooks>();

export function registerObjectHooks(purpose: MediaPurpose, value: ObjectHooks) {
  if (hooks.has(purpose) && process.env.NODE_ENV === "production")
    throw new Error(`DUPLICATE_OBJECT_HOOKS:${purpose}`);
  hooks.set(purpose, value);
}

export function objectHooks(purpose: MediaPurpose) {
  return hooks.get(purpose) ?? {};
}
