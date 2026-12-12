/**
 * Registry hiệu ứng khi buổi học đổi giờ/hủy/khôi phục (hợp đồng mục 4 của
 * m03-phan-cong.md). Lịch học (schedule) gọi `runLessonHooks` TRONG transaction
 * sau khi đã ghi Lesson; phần khác (báo vắng) đăng ký hook thay vì để schedule
 * ghi thẳng vào bảng của mình.
 */
import type { Prisma } from "@qllh/database";

export type LessonChange =
  /** Đổi ngày/giờ; `version` của buổi đã tăng. */
  | { kind: "rescheduled"; lessonIds: readonly string[] }
  | { kind: "cancelled"; lessonIds: readonly string[] }
  /** Buổi nháp được công bố (M04: tài liệu gắn chờ được chia sẻ cho lớp). */
  | { kind: "published"; lessonIds: readonly string[] }
  | { kind: "restored"; lessonIds: readonly string[] }
  /** Buổi được đánh dấu đã diễn ra / mở lại để sửa (ADR 0015). */
  | { kind: "completed"; lessonIds: readonly string[] }
  | { kind: "reopened"; lessonIds: readonly string[] };

export type LessonHookContext = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  now: Date;
  actorId: string | null;
  requestId: string;
};

/** Giờ mới dự kiến của các buổi đã công bố, cho bước xem trước đổi lịch. */
export type LessonTimePreview = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  now: Date;
  changes: readonly { lessonId: string; startsAt: Date }[];
};

export type LessonHook = {
  key: string;
  onChange(context: LessonHookContext, change: LessonChange): Promise<void>;
  /** Số đếm tác động (chỉ đọc) hiển thị trước khi giáo viên đổi giờ. */
  previewReschedule?(
    context: LessonTimePreview,
  ): Promise<Record<string, number>>;
};

const hooks = new Map<string, LessonHook>();

export function registerLessonHook(hook: LessonHook) {
  // Giống completion registry M02: HMR khi dev có thể nạp lại module.
  if (hooks.has(hook.key) && process.env.NODE_ENV === "production")
    throw new Error(`DUPLICATE_LESSON_HOOK:${hook.key}`);
  hooks.set(hook.key, hook);
}

export async function runLessonHooks(
  context: LessonHookContext,
  change: LessonChange,
) {
  if (change.lessonIds.length === 0) return;
  for (const hook of hooks.values()) await hook.onChange(context, change);
}

export async function previewRescheduleHooks(context: LessonTimePreview) {
  const impact: Record<string, number> = {};
  if (context.changes.length === 0) return impact;
  for (const hook of hooks.values())
    Object.assign(impact, await hook.previewReschedule?.(context));
  return impact;
}

export function lessonHookKeys() {
  return [...hooks.keys()];
}
