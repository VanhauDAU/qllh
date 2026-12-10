/**
 * Guard theo mục đích tải lên (hợp đồng mục 4 của m04-phan-cong.md). Pipeline
 * lưu trữ gọi guard khi dự trữ (thiết kế 8.1 bước 1): kho tài liệu đăng ký
 * `DOCUMENT_FILE`, nhật ký đăng ký `JOURNAL_IMAGE`. Guard ném DomainError khi
 * ngữ cảnh không hợp lệ (thư mục/nhật ký không thuộc workspace, đã khóa, quá số
 * lượng…). Không guard nào được gọi S3 hay ghi `MediaAsset`.
 */
import type { Prisma } from "@qllh/database";
import type { FormatGroup, M04UploadPurpose } from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";

export type PurposeGuardContext = {
  workspaceId: string;
  /** Ngữ cảnh client gửi kèm (`createUploadSchema.context`). */
  context: { folderId?: string; documentId?: string; journalId?: string };
  group: FormatGroup;
  bytes: number;
  now: Date;
};

export type PurposeGuard = (
  tx: Prisma.TransactionClient,
  actor: M01Actor,
  context: PurposeGuardContext,
) => Promise<void>;

const guards = new Map<M04UploadPurpose, PurposeGuard>();

export function registerPurposeGuard(
  purpose: M04UploadPurpose,
  guard: PurposeGuard,
) {
  // Như completion registry: HMR khi dev có thể nạp lại module đăng ký.
  if (guards.has(purpose) && process.env.NODE_ENV === "production")
    throw new Error(`DUPLICATE_PURPOSE_GUARD:${purpose}`);
  guards.set(purpose, guard);
}

/** Chạy guard của mục đích; mục đích chưa có guard thì không cho tải lên. */
export async function runPurposeGuard(
  tx: Prisma.TransactionClient,
  actor: M01Actor,
  purpose: M04UploadPurpose,
  context: PurposeGuardContext,
) {
  const guard = guards.get(purpose);
  if (!guard) throw new Error(`PURPOSE_GUARD_MISSING:${purpose}`);
  await guard(tx, actor, context);
}

export function purposeGuardKeys() {
  return [...guards.keys()];
}
