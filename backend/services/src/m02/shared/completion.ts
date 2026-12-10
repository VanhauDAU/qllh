/**
 * Registry hiệu ứng khi hoàn thành/mở lại lớp (ADR 0004 quyết định 7).
 * M02 đăng ký hiệu ứng tối thiểu (snapshot membership); các milestone sau
 * (bài tập, điểm danh, học phí…) đăng ký thêm mà không sửa luồng hoàn thành.
 * Hiệu ứng chạy TRONG transaction của coordinator, sau khi lớp đã khóa.
 */
import type { Prisma } from "@qllh/database";
import type { CompletionMode } from "@qllh/domain";

export type CompletionContext = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  classId: string;
  mode: CompletionMode;
  now: Date;
  actorId: string;
  requestId: string;
};

export type ReopenContext = Omit<CompletionContext, "mode"> & {
  membershipIds: readonly string[];
  reason: string;
};

export type CompletionPreviewContext = Pick<
  CompletionContext,
  "tx" | "workspaceId" | "classId" | "now"
>;

export type CompletionEffect = {
  key: string;
  onComplete(context: CompletionContext): Promise<void>;
  onReopen?(context: ReopenContext): Promise<void>;
  /**
   * Cảnh báo không chặn cho `completion-preview` (chỉ đọc): số đếm theo khóa,
   * ví dụ M03 trả số buổi tương lai sẽ bị hủy (thiết kế M03 mục 8.13).
   */
  preview?(context: CompletionPreviewContext): Promise<Record<string, number>>;
};

const effects = new Map<string, CompletionEffect>();

export function registerCompletionEffect(effect: CompletionEffect) {
  // Khi chạy dev, HMR có thể nạp lại module đăng ký trong khi registry vẫn giữ
  // bản cũ: ghi đè bản mới. Production nạp module đúng một lần nên trùng khóa
  // nghĩa là hai milestone dùng chung key — chặn ngay.
  if (effects.has(effect.key) && process.env.NODE_ENV === "production")
    throw new Error(`DUPLICATE_COMPLETION_EFFECT:${effect.key}`);
  effects.set(effect.key, effect);
}

export async function runCompletionEffects(context: CompletionContext) {
  for (const effect of effects.values()) await effect.onComplete(context);
}

export async function runReopenEffects(context: ReopenContext) {
  for (const effect of effects.values()) await effect.onReopen?.(context);
}

/** Gộp cảnh báo của mọi hiệu ứng; khóa trùng giữa hai hiệu ứng là lỗi lập trình. */
export async function previewCompletionEffects(
  context: CompletionPreviewContext,
) {
  const warnings: Record<string, number> = {};
  for (const effect of effects.values()) {
    const part = (await effect.preview?.(context)) ?? {};
    for (const [key, value] of Object.entries(part)) {
      if (key in warnings)
        throw new Error(`DUPLICATE_COMPLETION_WARNING:${key}`);
      warnings[key] = value;
    }
  }
  return warnings;
}

export function completionEffectKeys() {
  return [...effects.keys()];
}
