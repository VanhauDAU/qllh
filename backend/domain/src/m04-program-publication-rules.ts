/**
 * Công bố chương trình (ADR 0015,
 * docs/02-tong-quan/m04-cong-bo-chuong-trinh-thiet-ke.md, D01–D24). Phần thuần
 * (không zod) dùng chung cho service, worker và giao diện
 * (`@qllh/domain/client`); schema zod ở `m04-program-publication.ts`.
 *
 * `LessonPlan`/`ClassSyllabus` là BẢN SOẠN. Học viên chỉ đọc bản chốt gồm đúng
 * năm trường dưới đây; các bước dạy và ghi chú riêng không bao giờ công khai.
 */
export const programPublicFields = [
  "title",
  "objectives",
  "content",
  "preparation",
  "studentNotes",
] as const;
export type ProgramPublicField = (typeof programPublicFields)[number];
export type ProgramPublicContent = Record<ProgramPublicField, string>;

export const PROGRAM_PUBLICATION_LIMITS = {
  batchMax: 50,
  offsetMinutesMin: 1,
  offsetMinutesMax: 10_080,
  /** Gợi ý khi chọn "Trước buổi học". */
  offsetMinutesDefault: 1440,
  previewTtlSeconds: 300,
  historyPageSize: 20,
  /** Worker: số yêu cầu mỗi lượt quét và số lần thử tối đa. */
  releaseScanSize: 50,
  releaseAttemptsMax: 10,
} as const;

/** Lựa chọn nhanh cho "Trước buổi học": 1h, 12h, 24h, 48h, 7 ngày. */
export const programOffsetPresets = [60, 720, 1440, 2880, 10_080] as const;

export const programReleaseModes = [
  "BEFORE_START",
  "AT_START",
  "ON_COMPLETION",
  "FIXED_TIME",
] as const;
export type ProgramReleaseMode = (typeof programReleaseModes)[number];

/** Mặc định của lớp: chỉ gợi ý khi mở hộp công bố (D08), không có FIXED_TIME. */
export const programPolicyModes = [
  "MANUAL",
  "BEFORE_START",
  "AT_START",
  "ON_COMPLETION",
] as const;
export type ProgramPolicyMode = (typeof programPolicyModes)[number];

export const programActions = [
  "PUBLISH_NOW",
  "SCHEDULE",
  "RESCHEDULE",
  "REPLACE_PENDING_CONTENT",
  "CANCEL_PENDING",
  "HIDE",
  "SHOW_EXISTING",
] as const;
export type ProgramAction = (typeof programActions)[number];

export const syllabusActions = [
  "PUBLISH_NOW",
  "HIDE",
  "SHOW_EXISTING",
] as const;
export type SyllabusAction = (typeof syllabusActions)[number];

export type ProgramVisibility = "NEVER" | "VISIBLE" | "HIDDEN";
export type ProgramReleaseStatus =
  "PENDING" | "PUBLISHED" | "CANCELLED" | "SUPERSEDED" | "FAILED";

/** Lý do kết thúc một lịch chờ (lưu ở `reasonCode`, dịch ở giao diện). */
export const programReleaseReasons = [
  "USER_CANCELLED",
  "HIDDEN_BY_TEACHER",
  "REPLACED_BY_PUBLISH",
  "REPLACED_BY_SCHEDULE",
  "LESSON_CANCELLED",
  "LESSON_NOT_PUBLISHED",
  "CLASS_NOT_ACTIVE",
  "WORKSPACE_LOCKED",
  "RETRY_EXHAUSTED",
  "REVISION_INVALID",
] as const;
export type ProgramReleaseReason = (typeof programReleaseReasons)[number];

/** Vì sao một buổi không thực hiện được thao tác (trả ở bước xem trước). */
export const programBlockReasons = [
  "CLASS_NOT_ACTIVE",
  "LESSON_NOT_PUBLISHED",
  "LESSON_CANCELLED",
  "EMPTY_PUBLIC_CONTENT",
  "TIME_PASSED",
  "PENDING_EXISTS",
  "NO_PENDING",
  "NO_PUBLICATION",
  "DRAFT_STALE",
  "PUBLICATION_STALE",
  "LESSON_STALE",
] as const;
export type ProgramBlockReason = (typeof programBlockReasons)[number];

/** Thao tác chốt bản đang soạn (cần `expectedDraftVersion` và nội dung). */
export function programActionUsesDraft(action: ProgramAction) {
  return (
    action === "PUBLISH_NOW" ||
    action === "SCHEDULE" ||
    action === "REPLACE_PENDING_CONTENT"
  );
}

/** Thao tác nhận mốc mới từ giáo viên. */
export function programActionUsesRelease(action: ProgramAction) {
  return action === "SCHEDULE" || action === "RESCHEDULE";
}

// ---------------------------------------------------------------------------
// Nội dung công khai
// ---------------------------------------------------------------------------

/**
 * Chuẩn hóa một trường công khai: thống nhất xuống dòng, bỏ khoảng trắng hai
 * đầu, giữ nguyên dòng trống bên trong. Hàm SQL `m04_public_text()` phải cho
 * cùng kết quả (kiểm ở tests/integration/m04-program-publication).
 */
export function normalizePublicText(value: string) {
  return value.replace(/\r\n?/g, "\n").trim();
}

/** Chỉ lấy đúng năm trường công khai, không spread đối tượng nguồn. */
export function programPublicContent(
  source: Readonly<ProgramPublicContent>,
): ProgramPublicContent {
  return {
    title: normalizePublicText(source.title),
    objectives: normalizePublicText(source.objectives),
    content: normalizePublicText(source.content),
    preparation: normalizePublicText(source.preparation),
    studentNotes: normalizePublicText(source.studentNotes),
  };
}

export function programPublicIsEmpty(source: Readonly<ProgramPublicContent>) {
  return programPublicFields.every(
    (field) => normalizePublicText(source[field]) === "",
  );
}

export function sameProgramPublicContent(
  a: Readonly<ProgramPublicContent>,
  b: Readonly<ProgramPublicContent>,
) {
  return programPublicFields.every(
    (field) => normalizePublicText(a[field]) === normalizePublicText(b[field]),
  );
}

// ---------------------------------------------------------------------------
// Mốc thời gian
// ---------------------------------------------------------------------------

export type ProgramReleaseTiming = {
  mode: ProgramReleaseMode;
  offsetMinutes?: number | null;
  fixedAt?: Date | null;
};

/**
 * Mốc đến hạn theo trạng thái buổi hiện tại. `null` = chưa xác định: buổi chưa
 * hoàn thành với ON_COMPLETION (không suy từ `endsAt`, EX25).
 */
export function programReleaseDueAt(
  timing: ProgramReleaseTiming,
  lesson: { startsAt: Date; status: string; completedAt?: Date | null },
): Date | null {
  switch (timing.mode) {
    case "BEFORE_START":
      return new Date(
        lesson.startsAt.getTime() - (timing.offsetMinutes ?? 0) * 60_000,
      );
    case "AT_START":
      return new Date(lesson.startsAt);
    case "FIXED_TIME":
      return timing.fixedAt ? new Date(timing.fixedAt) : null;
    case "ON_COMPLETION":
      return lesson.status === "COMPLETED"
        ? new Date(lesson.completedAt ?? lesson.startsAt)
        : null;
  }
}

/** Phút chờ trước lần thử kế tiếp: 1, 2, 4, 8, 16, 30, 30… */
export function programRetryDelayMinutes(attempt: number) {
  return Math.min(30, 2 ** Math.max(0, attempt - 1));
}

// ---------------------------------------------------------------------------
// Trạng thái dẫn xuất
// ---------------------------------------------------------------------------

/** Nội dung buổi đang thật sự mở (chưa xét quyền từng học viên). */
export function programEffectiveVisible(
  visibility: ProgramVisibility,
  lesson: { status: string; publishedAt: Date | string | null },
) {
  return (
    visibility === "VISIBLE" &&
    (lesson.status === "SCHEDULED" || lesson.status === "COMPLETED") &&
    lesson.publishedAt !== null
  );
}

export const programContentStatuses = [
  "OPEN",
  "LOCKED",
  "SCHEDULED",
  "WAITING_COMPLETION",
  "WAITING_PROCESSING",
] as const;
export type ProgramContentStatus = (typeof programContentStatuses)[number];

/**
 * Trạng thái học viên thấy. Đang mở thì không nói gì về lịch cập nhật (EX61);
 * đã qua mốc mà worker chưa chạy thì vẫn chưa mở (không tin đồng hồ máy khách).
 */
export function programContentStatus(
  open: boolean,
  pending: { mode: ProgramReleaseMode; dueAt: Date | null } | null,
  now: Date,
): ProgramContentStatus {
  if (open) return "OPEN";
  if (!pending) return "LOCKED";
  if (!pending.dueAt) return "WAITING_COMPLETION";
  if (pending.dueAt.getTime() > now.getTime()) return "SCHEDULED";
  return "WAITING_PROCESSING";
}

/** Nhãn trạng thái công bố của một buổi ở cổng giáo viên (bảng mục 3.3). */
export const programLessonStates = [
  "LESSON_CANCELLED",
  "LESSON_DRAFT",
  "NEVER",
  "SCHEDULED",
  "VISIBLE",
  "VISIBLE_CHANGED",
  "VISIBLE_SCHEDULED",
  "HIDDEN",
] as const;
export type ProgramLessonState = (typeof programLessonStates)[number];

export function programLessonState(input: {
  lesson: { status: string; publishedAt: Date | string | null };
  visibility: ProgramVisibility;
  hasPending: boolean;
  hasUnpublishedChanges: boolean;
}): ProgramLessonState {
  if (input.lesson.status === "CANCELLED") return "LESSON_CANCELLED";
  if (input.visibility === "VISIBLE") {
    if (input.hasPending) return "VISIBLE_SCHEDULED";
    return input.hasUnpublishedChanges ? "VISIBLE_CHANGED" : "VISIBLE";
  }
  if (input.hasPending) return "SCHEDULED";
  if (input.visibility === "HIDDEN") return "HIDDEN";
  return input.lesson.status === "DRAFT" || input.lesson.publishedAt === null
    ? "LESSON_DRAFT"
    : "NEVER";
}

/**
 * Lịch chờ gần nhất bị hệ thống hủy hoặc lỗi mà từ đó chưa công bố lại: cần
 * báo cho giáo viên. Giáo viên tự hủy/thay/ẩn thì không phải sự cố.
 */
export function programReleaseIssue(
  last: {
    status: ProgramReleaseStatus;
    reasonCode: string | null;
    finishedAt: Date | string | null;
  } | null,
  publishedAt: Date | string | null,
) {
  if (!last || !last.finishedAt) return false;
  if (last.status !== "FAILED" && last.status !== "CANCELLED") return false;
  if (
    last.reasonCode === "USER_CANCELLED" ||
    last.reasonCode === "HIDDEN_BY_TEACHER"
  )
    return false;
  return (
    !publishedAt ||
    new Date(last.finishedAt).getTime() > new Date(publishedAt).getTime()
  );
}
