/**
 * Domain M04 dùng chung: lưu trữ tệp, kho tài liệu (thiết kế M04 mục 5, 8, 11;
 * ADR 0007). Nhật ký buổi học đã bị thay bằng Nhận xét (ADR 0013,
 * m04-feedback.ts). Bảng định dạng ở m04-formats.ts.
 */
import { z } from "zod";
import { formatGroups, m04UploadPurposes } from "./m04-formats";

export * from "./m04-formats";

// ---------------------------------------------------------------------------
// Enum (khớp enum Prisma cùng tên)
// ---------------------------------------------------------------------------

export const mediaPurposes = [
  "AVATAR",
  "SUPPORT_ATTACHMENT",
  "CLASS_IMAGE",
  "DOCUMENT_FILE",
  "DOCUMENT_THUMB",
  /** Ngừng dùng (ADR 0013); giữ để khớp enum Prisma. */
  "JOURNAL_IMAGE",
  /** Không dùng: tệp đề bài là phiên bản kho (M05-D08); giữ để khớp enum. */
  "ASSIGNMENT_FILE",
  /** Tệp bài nộp của học viên (M05-D07). */
  "SUBMISSION_FILE",
  // Khai báo sẵn, chưa mở API (M06).
  "TUITION_RECEIPT",
  /** Tệp chữa của giáo viên (M05, Q08). */
  "GRADE_FILE",
] as const;
export type MediaPurpose = (typeof mediaPurposes)[number];

export const mediaStatuses = [
  "PENDING",
  "UPLOADED",
  "SCANNING",
  "READY",
  "REJECTED",
  "ORPHANED",
  "DELETED",
  "FAILED",
  "TRASHED",
] as const;
export type MediaStatus = (typeof mediaStatuses)[number];

/** Trạng thái SRS (STORAGE-024) hiển thị cho người dùng. */
export type StorageDisplayStatus =
  "UPLOADING" | "PROCESSING" | "READY" | "REJECTED" | "FAILED" | "TRASHED";
export function storageDisplayStatus(
  status: MediaStatus,
): StorageDisplayStatus {
  switch (status) {
    case "PENDING":
      return "UPLOADING";
    case "UPLOADED":
    case "SCANNING":
      return "PROCESSING";
    case "READY":
    case "ORPHANED":
      return "READY";
    case "FAILED":
      return "FAILED";
    case "TRASHED":
      return "TRASHED";
    default:
      return "REJECTED";
  }
}

export const uploadReservationStatuses = [
  "RESERVED",
  "SETTLED",
  "RELEASED",
] as const;
export const documentKinds = ["FILE", "LINK"] as const;
export type DocumentKind = (typeof documentKinds)[number];
export const externalProviders = ["YOUTUBE", "DRIVE", "OTHER"] as const;
export type ExternalProvider = (typeof externalProviders)[number];
/** `JOURNAL` ngừng dùng (ADR 0013); giữ để khớp enum Prisma. */
export const completionMaterialKinds = ["DOCUMENT", "JOURNAL"] as const;

/** Trạng thái chia sẻ tính lúc đọc (thiết kế 7.2), không lưu. */
export type ShareState = "SCHEDULED" | "ACTIVE" | "EXPIRED" | "REVOKED";
export function shareState(
  share: { startsAt: Date; expiresAt: Date | null; revokedAt: Date | null },
  now: Date,
): ShareState {
  if (share.revokedAt) return "REVOKED";
  if (now < share.startsAt) return "SCHEDULED";
  if (share.expiresAt && now >= share.expiresAt) return "EXPIRED";
  return "ACTIVE";
}

// ---------------------------------------------------------------------------
// Giới hạn (S13, S14, S15)
// ---------------------------------------------------------------------------

export const M04_LIMITS = {
  fileNameMax: 200,
  folderNameMax: 100,
  documentNameMax: 200,
  documentDescriptionMax: 5000,
  documentNoteMax: 5000,
  tagsMax: 10,
  tagMax: 30,
  versionChangeNoteMax: 1000,
  externalUrlMax: 2048,
  shareTitleMax: 200,
  shareDescriptionMax: 1000,
  reasonMax: 1000,
  /** Phần multipart cố định 10 MB (thiết kế 8.1). */
  multipartPartBytes: 10_000_000,
  /** Số URL phần cấp một lần. */
  multipartPartsPerRequest: 20,
  /** Tải xuống lớn hơn ngưỡng này chuyển hướng tới URL ký (M04-D06). */
  streamDownloadMaxBytes: 20_000_000,
  /** Số lần thử lại xử lý tối đa trước khi `REJECTED PROCESSING_FAILED`. */
  processingRetriesMax: 5,
  thumbnailWidth: 480,
  pageSizeDefault: 20,
  pageSizeMax: 100,
  bulkMax: 100,
} as const;

/** Bảng màu thư mục (thiết kế 5.2), cùng token với màu nhật ký. */
export const folderColors = [
  "gray",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "blue",
  "purple",
  "pink",
] as const;
export type FolderColor = (typeof folderColors)[number];

// ---------------------------------------------------------------------------
// Cấu hình Admin (thiết kế 5.5) — số nguyên trong biên, Admin chỉ được hạ trần
// ---------------------------------------------------------------------------

export const M04_SETTING_DEFAULTS = {
  "storage.upload_url_ttl_seconds": 900,
  "storage.multipart_threshold_bytes": 20_000_000,
  "storage.max_parallel_uploads": 3,
  "storage.max_files_per_batch": 20,
  "storage.max_image_megapixels": 40,
  "storage.signed_url_seconds": 60,
  "storage.reservation_ttl_hours": 24,
  "storage.orphan_grace_days": 7,
  "storage.trash_retention_days": 30,
  "storage.format_max_bytes.PDF": 100_000_000,
  "storage.format_max_bytes.WORD": 50_000_000,
  "storage.format_max_bytes.EXCEL": 50_000_000,
  "storage.format_max_bytes.POWERPOINT": 100_000_000,
  "storage.format_max_bytes.TEXT": 5_000_000,
  "storage.format_max_bytes.CSV": 20_000_000,
  "storage.format_max_bytes.IMAGE": 20_000_000,
  "storage.format_max_bytes.GIF": 10_000_000,
  "storage.format_max_bytes.AUDIO": 50_000_000,
  "storage.format_max_bytes.VIDEO": 200_000_000,
  "library.max_folders": 1000,
  "library.max_documents": 10_000,
  "library.max_depth": 10,
} as const;

export type M04SettingKey = keyof typeof M04_SETTING_DEFAULTS;

export const M04_SETTING_BOUNDS: Record<
  M04SettingKey,
  readonly [number, number]
> = {
  "storage.upload_url_ttl_seconds": [300, 3600],
  "storage.multipart_threshold_bytes": [5_000_000, 20_000_000],
  "storage.max_parallel_uploads": [1, 3],
  "storage.max_files_per_batch": [1, 20],
  "storage.max_image_megapixels": [10, 40],
  "storage.signed_url_seconds": [30, 300],
  "storage.reservation_ttl_hours": [1, 48],
  "storage.orphan_grace_days": [7, 30],
  "storage.trash_retention_days": [30, 90],
  "storage.format_max_bytes.PDF": [1_000_000, 100_000_000],
  "storage.format_max_bytes.WORD": [1_000_000, 50_000_000],
  "storage.format_max_bytes.EXCEL": [1_000_000, 50_000_000],
  "storage.format_max_bytes.POWERPOINT": [1_000_000, 100_000_000],
  "storage.format_max_bytes.TEXT": [1_000_000, 5_000_000],
  "storage.format_max_bytes.CSV": [1_000_000, 20_000_000],
  "storage.format_max_bytes.IMAGE": [1_000_000, 20_000_000],
  "storage.format_max_bytes.GIF": [1_000_000, 10_000_000],
  "storage.format_max_bytes.AUDIO": [1_000_000, 50_000_000],
  "storage.format_max_bytes.VIDEO": [1_000_000, 200_000_000],
  "library.max_folders": [100, 1000],
  "library.max_documents": [1000, 10_000],
  "library.max_depth": [3, 10],
};

// ---------------------------------------------------------------------------
// Mã lỗi M04 (thiết kế mục 11). WORKSPACE_LOCKED, CLASS_NOT_FOUND dùng lại M02;
// LESSON_NOT_FOUND, MEMBERSHIP_NOT_FOUND dùng lại M03.
// ---------------------------------------------------------------------------

export const m04ErrorCodes = [
  // Tệp và tải lên
  "FILE_TYPE_BLOCKED",
  "FILE_TYPE_NOT_ALLOWED",
  "FILE_TOO_LARGE",
  "QUOTA_EXCEEDED",
  "UPLOAD_NOT_FOUND",
  "UPLOAD_EXPIRED",
  "UPLOAD_MISMATCH",
  "TYPE_MISMATCH",
  "MACRO_NOT_ALLOWED",
  "IMAGE_TOO_LARGE",
  "PROCESSING_FAILED",
  "OBJECT_NOT_READY",
  "EXTERNAL_URL_INVALID",
  "FILE_NOT_FOUND",
  // Kho tài liệu
  "FOLDER_NOT_FOUND",
  "DOCUMENT_NOT_FOUND",
  "VERSION_NOT_FOUND",
  "FOLDER_CYCLE",
  "FOLDER_DEPTH_EXCEEDED",
  "FOLDER_NOT_EMPTY",
  "ROOT_IMMUTABLE",
  "NAME_CONFLICT",
  "LIBRARY_LIMIT_REACHED",
  "VERSION_IN_USE",
  "DOCUMENT_IN_USE",
  // Chia sẻ
  "SHARE_NOT_FOUND",
  "SHARE_EXISTS",
  "SHARE_NOT_ALLOWED",
  "PREVIEW_UNSUPPORTED",
  "SHARES_CONFIRMATION_REQUIRED",
  // Nhận xét theo buổi (ADR 0013)
  "FEEDBACK_LESSON_NOT_OPEN",
  "FEEDBACK_NOT_ELIGIBLE",
  "FEEDBACK_STALE",
  "FEEDBACK_PREVIEW_CHANGED",
  "FEEDBACK_EMPTY",
  "FEEDBACK_INVALID",
  "FEEDBACK_ATTENDANCE_REQUIRED",
  // Chương trình: giáo án, mẫu, tổng quan lớp (ADR 0013)
  "LESSON_PLAN_INVALID",
  "LESSON_PLAN_STALE",
  "LESSON_PLAN_LOCKED",
  "LESSON_PLAN_SOURCE_EMPTY",
  "PLAN_TEMPLATE_NOT_FOUND",
  "PLAN_TEMPLATE_LIMIT",
  "PLAN_TEMPLATE_STALE",
  "SYLLABUS_STALE",
  // Công bố chương trình (ADR 0015)
  "PROGRAM_PUBLICATION_STALE",
  "PROGRAM_LESSON_STALE",
  "PROGRAM_POLICY_STALE",
  "PROGRAM_EMPTY_PUBLIC_CONTENT",
  "PROGRAM_RELEASE_TIME_PASSED",
  "PROGRAM_NOT_PUBLISHABLE",
  "PROGRAM_PENDING_EXISTS",
  "PROGRAM_NO_PENDING",
  "PROGRAM_NO_PUBLICATION",
  "PROGRAM_PREVIEW_EXPIRED",
  "PROGRAM_PREVIEW_MISMATCH",
  "PROGRAM_BATCH_INVALID",
  // Chung
  "STALE_VERSION",
  "IDEMPOTENCY_CONFLICT",
] as const;
export type M04ErrorCode = (typeof m04ErrorCodes)[number];

// ---------------------------------------------------------------------------
// Sự kiện outbox/audit M04 — một nguồn duy nhất (hợp đồng mục 4 của
// m04-phan-cong.md). Payload chỉ mang ID/số đếm/thời điểm: không tên tệp nội
// bộ, không ghi chú, không nội dung nhận xét, không URL ký.
// ---------------------------------------------------------------------------

export const M04_EVENTS = {
  // --- Lưu trữ (storage) ---
  /** Payload: { assetId, workspaceId } — worker `m04-object-process` xác minh. */
  objectUploaded: "m04.object.uploaded",
  objectReady: "m04.object.ready",
  /** Payload: { workspaceId, assetId, purpose, uploaderId, code } — báo người tải lên. */
  objectRejected: "m04.object.rejected",
  objectTrashed: "m04.object.trashed",
  objectRestored: "m04.object.restored",
  objectPurged: "m04.object.purged",
  uploadCancelled: "m04.upload.cancelled",
  /** Payload: { workspaceId, threshold: 80|90|100, cycle } */
  quotaThreshold: "m04.quota.threshold",
  usageReconciled: "m04.usage.reconciled",
  // --- Kho tài liệu (library) ---
  folderCreated: "m04.folder.created",
  folderUpdated: "m04.folder.updated",
  folderMoved: "m04.folder.moved",
  folderTrashed: "m04.folder.trashed",
  folderRestored: "m04.folder.restored",
  documentCreated: "m04.document.created",
  documentUpdated: "m04.document.updated",
  documentMoved: "m04.document.moved",
  documentCopied: "m04.document.copied",
  documentTrashed: "m04.document.trashed",
  documentRestored: "m04.document.restored",
  documentPurged: "m04.document.purged",
  versionCreated: "m04.version.created",
  versionMadeCurrent: "m04.version.made_current",
  versionTrashed: "m04.version.trashed",
  /** Payload: { classId, shareIds[], actionId } — gộp thông báo theo lớp + lần thao tác. */
  documentShared: "m04.document.shared",
  shareUpdated: "m04.share.updated",
  shareVersionSwitched: "m04.share.version_switched",
  shareRevoked: "m04.share.revoked",
  lessonDocumentAttached: "m04.lesson_document.attached",
  lessonDocumentRemoved: "m04.lesson_document.removed",
  // --- Nhận xét theo buổi (ADR 0013) ---
  feedbackDraftSaved: "m04.feedback.draft_saved",
  /** Payload: { workspaceId, lessonId, feedbackIds[], actionId } — lần gửi đầu. */
  feedbackSent: "m04.feedback.sent",
  /** Payload như `feedbackSent` — gửi lại bản đã sửa. */
  feedbackUpdated: "m04.feedback.updated",
  feedbackHidden: "m04.feedback.hidden",
  // --- Chương trình (ADR 0013) — chỉ audit, không thông báo ---
  lessonPlanCopied: "m04.lesson_plan.copied",
  lessonPlanTemplateApplied: "m04.lesson_plan.template_applied",
  planTemplateCreated: "m04.plan_template.created",
  planTemplateUpdated: "m04.plan_template.updated",
  planTemplateDeleted: "m04.plan_template.deleted",
  // --- Công bố chương trình (ADR 0015) — chỉ audit; cũng là lịch sử công bố.
  // Metadata: ID, số bản, mốc, lý do; không có nội dung giáo án.
  programPublished: "m04.program.publication.published",
  programScheduled: "m04.program.publication.scheduled",
  programRescheduled: "m04.program.publication.rescheduled",
  programPendingReplaced: "m04.program.publication.pending_replaced",
  programPendingCancelled: "m04.program.publication.pending_cancelled",
  programReleaseFailed: "m04.program.publication.release_failed",
  programHidden: "m04.program.publication.hidden",
  programShown: "m04.program.publication.shown",
  programMigrated: "m04.program.publication.migrated",
  syllabusPublished: "m04.program.syllabus.published",
  syllabusHidden: "m04.program.syllabus.hidden",
  syllabusShown: "m04.program.syllabus.shown",
  syllabusMigrated: "m04.program.syllabus.migrated",
  programPolicyUpdated: "m04.program.policy.updated",
} as const;
export type M04Event = (typeof M04_EVENTS)[keyof typeof M04_EVENTS];

// ---------------------------------------------------------------------------
// Mã hiển thị
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Hợp đồng tải lên (storage ↔ FileUploader) — thiết kế 8.1, 8.2, 11
// ---------------------------------------------------------------------------

export const formatGroupSchema = z.enum(formatGroups);
export const uploadPurposeSchema = z.enum(m04UploadPurposes);

/**
 * Ngữ cảnh theo mục đích: `DOCUMENT_FILE` → folderId/documentId;
 * `SUBMISSION_FILE` → membershipId + assignmentId; `GRADE_FILE` → gradeRevisionId.
 */
export const uploadContextSchema = z.object({
  folderId: z.string().min(1).max(40).optional(),
  documentId: z.string().min(1).max(40).optional(),
  membershipId: z.string().min(1).max(40).optional(),
  assignmentId: z.string().min(1).max(40).optional(),
  gradeRevisionId: z.string().min(1).max(40).optional(),
});
export type UploadContext = z.output<typeof uploadContextSchema>;

/** `POST /api/m04/uploads` (giáo viên) và `POST /api/m05/me/uploads` (học viên). */
export const createUploadSchema = z.object({
  purpose: uploadPurposeSchema,
  name: z.string().trim().min(1).max(255),
  bytes: z.number().int().positive().max(1_000_000_000),
  declaredMime: z.string().trim().max(100).default("application/octet-stream"),
  context: uploadContextSchema.default({}),
});
export type CreateUploadInput = z.input<typeof createUploadSchema>;

export type UploadPartUrl = { partNumber: number; url: string };

export type UploadTicket = {
  uploadId: string;
  mode: "SINGLE" | "MULTIPART";
  expiresAt: string;
  /** SINGLE: URL PUT với Content-Length cố định. */
  url?: string;
  /** MULTIPART: lô URL phần đầu; xin thêm qua `POST …/parts`. */
  parts?: UploadPartUrl[];
  partBytes?: number;
  partCount?: number;
};

/** `POST /api/m04/uploads/{id}/parts` */
export const uploadPartsSchema = z.object({
  partNumbers: z
    .array(z.number().int().min(1).max(10_000))
    .min(1)
    .max(M04_LIMITS.multipartPartsPerRequest),
});

/** `POST /api/m04/uploads/{id}/complete` */
export const completeUploadSchema = z.object({
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(10_000),
        etag: z.string().min(1).max(200),
      }),
    )
    .max(10_000)
    .optional(),
});

/** `GET /api/m04/uploads/{id}` — trạng thái để khay tải lên hỏi lại. */
export type UploadStatusView = {
  uploadId: string;
  status: StorageDisplayStatus;
  rejectionCode: string | null;
  bytes: number | null;
  /** Tài liệu/phiên bản tạo từ lượt tải này (nếu có). */
  documentId?: string | null;
  versionId?: string | null;
};

// ---------------------------------------------------------------------------
// Schema dùng chung
// ---------------------------------------------------------------------------

export const m04ReasonSchema = z
  .string()
  .trim()
  .min(1)
  .max(M04_LIMITS.reasonMax);
export const m04IdSchema = z.string().min(1).max(40);

/** Liên kết ngoài: chỉ `https:` (STORAGE-035). */
export const externalUrlSchema = z
  .string()
  .trim()
  .max(M04_LIMITS.externalUrlMax)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && Boolean(url.hostname);
    } catch {
      return false;
    }
  }, "EXTERNAL_URL_INVALID");

/** Nhận diện YouTube/Drive để nhúng có kiểm soát (thiết kế 8.8). */
export function detectExternalProvider(value: string): {
  provider: ExternalProvider;
  embedUrl: string | null;
} {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { provider: "OTHER", embedUrl: null };
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const isYoutube =
    host === "youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com";
  // Danh sách phát (`/playlist?list=`): nhúng cả danh sách. Danh sách Mix
  // ("RD" + mã video) không nhúng được dạng `videoseries` nên nhúng video gốc.
  const listId =
    isYoutube && url.pathname === "/playlist"
      ? url.searchParams.get("list")
      : null;
  if (listId && /^[\w-]{10,64}$/.test(listId)) {
    const seed = /^RD([\w-]{11})$/.exec(listId)?.[1];
    return {
      provider: "YOUTUBE",
      embedUrl: seed
        ? `https://www.youtube-nocookie.com/embed/${seed}`
        : `https://www.youtube-nocookie.com/embed/videoseries?list=${listId}`,
    };
  }
  const youtubeId =
    host === "youtu.be"
      ? url.pathname.slice(1).split("/")[0]
      : isYoutube
        ? url.pathname === "/watch"
          ? url.searchParams.get("v")
          : /^\/(embed|shorts|live)\//.test(url.pathname)
            ? url.pathname.split("/")[2]
            : null
        : null;
  if (youtubeId && /^[\w-]{6,20}$/.test(youtubeId))
    return {
      provider: "YOUTUBE",
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}`,
    };
  if (host === "drive.google.com") {
    const match = url.pathname.match(/^\/file\/d\/([\w-]{10,100})/);
    const id = match?.[1] ?? url.searchParams.get("id");
    if (id && /^[\w-]{10,100}$/.test(id))
      return {
        provider: "DRIVE",
        embedUrl: `https://drive.google.com/file/d/${id}/preview`,
      };
    return { provider: "DRIVE", embedUrl: null };
  }
  return { provider: "OTHER", embedUrl: null };
}

/** Nhãn tài liệu: ≤10 nhãn, mỗi nhãn ≤30 ký tự, không trùng (so chữ thường). */
export const documentTagsSchema = z
  .array(z.string().trim().min(1).max(M04_LIMITS.tagMax))
  .max(M04_LIMITS.tagsMax)
  .transform((tags) => {
    const seen = new Set<string>();
    return tags.filter((tag) => {
      const key = tag.normalize("NFC").toLocaleLowerCase("vi");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });
