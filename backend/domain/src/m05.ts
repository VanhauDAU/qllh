/**
 * Domain M05 dùng chung: bài tập, bài nộp, chấm điểm (thiết kế M05 mục 5, 11,
 * 12.7; ADR 0011). Hạn ở m05-deadline.ts, điểm ở m05-grade.ts (hàm thuần, dùng
 * được ở trình duyệt qua `@qllh/domain/client`).
 */
import { z } from "zod";
import { externalUrlSchema } from "./m04";

// ---------------------------------------------------------------------------
// Enum (khớp enum Prisma cùng tên)
// ---------------------------------------------------------------------------

export const assignmentKinds = [
  "VOCABULARY",
  "GRAMMAR",
  "LISTENING",
  "SPEAKING",
  "READING",
  "WRITING",
  "MIXED",
  "OTHER",
] as const;
export type AssignmentKind = (typeof assignmentKinds)[number];

export const assignmentScopes = ["CLASS", "INDIVIDUAL"] as const;
export type AssignmentScope = (typeof assignmentScopes)[number];

export const assignmentStatuses = [
  "DRAFT",
  "PUBLISHED",
  "CLOSED",
  "WITHDRAWN",
] as const;
export type AssignmentStatus = (typeof assignmentStatuses)[number];

export const assignmentCloseReasons = ["MANUAL", "CLASS_COMPLETED"] as const;
export type AssignmentCloseReason = (typeof assignmentCloseReasons)[number];

export const assignmentChangeKinds = ["INITIAL", "MINOR", "MAJOR"] as const;
export type AssignmentChangeKind = (typeof assignmentChangeKinds)[number];

/** Ghi âm/video là `FILE` thuộc nhóm âm thanh/video. */
export const submissionForms = ["TEXT", "FILE", "LINK"] as const;
export type SubmissionForm = (typeof submissionForms)[number];

export const targetSources = [
  "PUBLISH",
  "INDIVIDUAL",
  "JOINED",
  "RETURNED",
] as const;
export type TargetSource = (typeof targetSources)[number];

export const dueChangeKinds = ["CLASS", "INDIVIDUAL", "RESUBMIT"] as const;
export type DueChangeKind = (typeof dueChangeKinds)[number];

export const attemptStatuses = [
  "DRAFT",
  "SUBMITTED",
  "SUPERSEDED",
  "RETAINED",
] as const;
export type AttemptStatus = (typeof attemptStatuses)[number];

export const resubmitStatuses = ["OPEN", "FULFILLED", "CANCELLED"] as const;
export type ResubmitStatus = (typeof resubmitStatuses)[number];

export const gradeStatuses = ["DRAFT", "RETURNED"] as const;
export type GradeStatus = (typeof gradeStatuses)[number];

export const gradeDisputeStatuses = [
  "PENDING",
  "KEPT",
  "CORRECTED",
  "WITHDRAWN",
] as const;
export type GradeDisputeStatus = (typeof gradeDisputeStatuses)[number];

// ---------------------------------------------------------------------------
// Giới hạn cố định (S13-C là trần; phần Admin chỉnh được ở M05_SETTING_*)
// ---------------------------------------------------------------------------

export const M05_LIMITS = {
  titleMax: 150,
  linkLabelMax: 200,
  attachmentCaptionMax: 200,
  reasonMax: 1000,
  changeNoteMax: 1000,
  privateNoteMax: 5000,
  disputeBodyMax: 2000,
  disputeResponseMax: 2000,
  finalCommentMax: 5000,
  /** Bài tập tối đa trong một buổi (thiết kế 12.4). */
  assignmentsPerLesson: 20,
  /** Nháp bài làm được giữ bao lâu sau khi bài đóng hoặc thu hồi (mục 14). */
  closedDraftDays: 30,
  /** Ghi âm trên trình duyệt (Q05). */
  recordingMaxSeconds: 600,
  defaultMaxScore: 10,
  bulkMax: 100,
  pageSizeDefault: 20,
  pageSizeMax: 100,
} as const;

// ---------------------------------------------------------------------------
// Cấu hình Admin (thiết kế 5.5). Số nguyên trong biên; khóa bật/tắt tách riêng.
// ---------------------------------------------------------------------------

export const M05_SETTING_DEFAULTS = {
  "assignment.max_files": 10,
  "assignment.max_file_bytes": 100_000_000,
  "assignment.max_total_bytes": 300_000_000,
  "assignment.max_links": 10,
  "assignment.max_body_chars": 30_000,
  "submission.max_files": 5,
  "submission.max_file_bytes": 50_000_000,
  "submission.max_total_bytes": 150_000_000,
  "submission.max_links": 5,
  "submission.max_text_chars": 20_000,
  "submission.max_replacements": 20,
  "grading.max_score_limit": 1000,
  "grading.feedback_max_chars": 10_000,
  "grading.attachment_max_files": 5,
  "grading.attachment_max_bytes": 50_000_000,
  "grading.dispute_window_days": 7,
} as const;
export type M05SettingKey = keyof typeof M05_SETTING_DEFAULTS;

export const M05_SETTING_BOUNDS: Record<
  M05SettingKey,
  readonly [number, number]
> = {
  "assignment.max_files": [1, 10],
  "assignment.max_file_bytes": [1_000_000, 100_000_000],
  "assignment.max_total_bytes": [10_000_000, 300_000_000],
  "assignment.max_links": [0, 10],
  "assignment.max_body_chars": [1000, 30_000],
  "submission.max_files": [1, 5],
  "submission.max_file_bytes": [1_000_000, 50_000_000],
  "submission.max_total_bytes": [10_000_000, 150_000_000],
  "submission.max_links": [0, 5],
  "submission.max_text_chars": [1000, 20_000],
  "submission.max_replacements": [5, 50],
  "grading.max_score_limit": [10, 1000],
  "grading.feedback_max_chars": [1000, 10_000],
  "grading.attachment_max_files": [0, 5],
  "grading.attachment_max_bytes": [1_000_000, 50_000_000],
  /** 0 = tắt đề nghị xem lại. */
  "grading.dispute_window_days": [0, 30],
};

export const M05_FLAG_DEFAULTS = {
  "assignment.reminders_enabled": true,
} as const;
export type M05FlagKey = keyof typeof M05_FLAG_DEFAULTS;

// ---------------------------------------------------------------------------
// Mã lỗi M05 (thiết kế mục 11). Dùng lại: WORKSPACE_LOCKED, CLASS_NOT_FOUND
// (M02); LESSON_NOT_FOUND, MEMBERSHIP_NOT_FOUND, DISPUTE_WINDOW_CLOSED (M03);
// QUOTA_EXCEEDED, FILE_*, OBJECT_NOT_READY, IDEMPOTENCY_CONFLICT (M04).
// ---------------------------------------------------------------------------

export const m05ErrorCodes = [
  // Bài tập
  "ASSIGNMENT_NOT_FOUND",
  "ASSIGNMENT_NOT_PUBLISHABLE",
  "ASSIGNMENT_DRAFT_STALE",
  "ASSIGNMENT_FILE_LIMIT",
  "ASSIGNMENT_ALREADY_PUBLISHED",
  "ASSIGNMENT_NOT_OPEN",
  "ASSIGNMENT_STATE_INVALID",
  "DUE_IN_PAST",
  "GRADE_CONFIG_LOCKED",
  "TARGET_NOT_FOUND",
  "TARGET_NOT_ELIGIBLE",
  // Bài nộp
  "SUBMISSION_NOT_FOUND",
  "SUBMISSION_CLOSED",
  "SUBMISSION_DRAFT_STALE",
  "SUBMISSION_EMPTY",
  "SUBMISSION_FORM_NOT_ALLOWED",
  "SUBMISSION_LIMIT",
  "MEMBER_NOT_ACTIVE",
  "RESUBMIT_EXISTS",
  "RESUBMIT_NOT_OPEN",
  // Chấm
  "GRADE_NOT_FOUND",
  "SCORE_OUT_OF_RANGE",
  "GRADE_INCOMPLETE",
  "GRADE_MODE_MISMATCH",
  "GRADE_DRAFT_STALE",
  "GRADE_ALREADY_RETURNED",
  "CHANGE_REASON_REQUIRED",
  "DISPUTE_NOT_FOUND",
  "DISPUTE_NOT_PENDING",
  "DISPUTE_EXISTS",
] as const;
export type M05ErrorCode = (typeof m05ErrorCodes)[number];

// ---------------------------------------------------------------------------
// Sự kiện outbox/audit M05 — một nguồn duy nhất. Payload chỉ mang ID, số đếm,
// thời điểm: không tiêu đề, không điểm, không nhận xét, không nội dung bài làm,
// không URL ký.
// ---------------------------------------------------------------------------

export const M05_EVENTS = {
  // --- Đề bài (chỉ audit trừ khi ghi "→ thông báo") ---
  assignmentCreated: "m05.assignment.created",
  assignmentDraftSaved: "m05.assignment.draft-saved",
  /** Đổi loại, buổi, hình thức nộp của bài đã công bố. */
  assignmentUpdated: "m05.assignment.updated",
  /** Bỏ bản sửa đề chưa đăng. */
  assignmentRevisionDiscarded: "m05.assignment.revision-discarded",
  /** → thông báo. Payload: { workspaceId, classId, assignmentId, targetIds[] } */
  assignmentPublished: "m05.assignment.published",
  assignmentScheduled: "m05.assignment.scheduled",
  assignmentUnscheduled: "m05.assignment.unscheduled",
  /** → thông báo giáo viên. Payload: { workspaceId, classId, assignmentId, reasons[] } */
  assignmentPublishFailed: "m05.assignment.publish-failed",
  /** → thông báo target nhận bài khi giao riêng thêm hoặc vào lớp/quay lại. */
  targetsAssigned: "m05.assignment.targets-assigned",
  targetRevoked: "m05.assignment.target-revoked",
  /** → thông báo. Payload: { workspaceId, classId, assignmentId, targetIds[], dueAt } */
  dueChanged: "m05.assignment.due-changed",
  /** → thông báo khi `changeKind = MAJOR`. Payload thêm { revisionId, changeKind } */
  assignmentRevised: "m05.assignment.revised",
  assignmentClosed: "m05.assignment.closed",
  assignmentReopened: "m05.assignment.reopened",
  /** → thông báo học viên chưa nộp. */
  assignmentWithdrawn: "m05.assignment.withdrawn",
  assignmentTrashed: "m05.assignment.trashed",
  assignmentDeleted: "m05.assignment.deleted",
  // --- Bài nộp ---
  /** → thông báo giáo viên (gộp theo bài, 10 phút). Payload: { …, targetId, attemptId } */
  submissionSubmitted: "m05.submission.submitted",
  /** → thông báo học viên. Payload: { …, targetId, resubmitRequestId } */
  resubmitRequested: "m05.submission.resubmit-requested",
  resubmitCancelled: "m05.submission.resubmit-cancelled",
  // --- Chấm ---
  /** → thông báo học viên. Payload: { …, targetId, gradeRevisionId } */
  gradeReturned: "m05.grade.returned",
  /** → thông báo học viên (bản sửa đã trả). */
  gradeCorrected: "m05.grade.corrected",
  /** → thông báo giáo viên. Payload: { …, disputeId, gradeRevisionId } */
  disputeOpened: "m05.grade.dispute-opened",
  /** → thông báo học viên. */
  disputeResolved: "m05.grade.dispute-resolved",
  disputeWithdrawn: "m05.grade.dispute-withdrawn",
  finalEvaluationReturned: "m05.final-evaluation.returned",
  exported: "m05.export",
} as const;
export type M05Event = (typeof M05_EVENTS)[keyof typeof M05_EVENTS];

// ---------------------------------------------------------------------------
// Schema dùng chung
// ---------------------------------------------------------------------------

export const m05IdSchema = z.string().min(1).max(40);
export const m05ReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(M05_LIMITS.reasonMax);

/** Văn bản thuần: giữ xuống dòng, bỏ ký tự điều khiển khác (Q15). */
export function plainText(max: number) {
  return z
    .string()
    .max(max)
    .transform((value) =>
      value
        .normalize("NFC")
        .replace(/\r\n?/g, "\n")
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ""),
    );
}

/** Liên kết trong đề và bài làm: chỉ `https:`, nhãn tùy chọn. */
export const m05LinkSchema = z.object({
  url: externalUrlSchema,
  label: z.string().trim().max(M05_LIMITS.linkLabelMax).default(""),
});
export type M05Link = z.output<typeof m05LinkSchema>;

/** `POST /api/m05/me/uploads` — tệp bài nộp của học viên (SUBMISSION_FILE). */
export const memberUploadSchema = z.object({
  membershipId: m05IdSchema,
  assignmentId: m05IdSchema,
});
