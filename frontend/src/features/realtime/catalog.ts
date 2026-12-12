/**
 * Danh mục loại thông báo (ADR 0012, thiết kế realtime mục 5): một nguồn duy
 * nhất cho chữ hiển thị (chuông, toast, thông báo màn hình máy), mức âm báo
 * và các "chủ đề" để màn hình đang mở tự làm mới.
 */

export type NotificationTone =
  | "info"
  | "important"
  | "positive"
  | "negative"
  /** Chỉ hiện trong chuông: không toast, không âm, không thông báo màn hình máy. */
  | "silent";

export type RealtimeTopic =
  | "notifications"
  | "admissions"
  | "absences"
  | "attendance"
  | "schedule"
  | "membership"
  | "documents"
  | "feedback"
  | "classes"
  | "integration"
  /** Chương trình lớp: giáo án, tổng quan lớp (tín hiệu đồng bộ, không thông báo). */
  | "program"
  /** M05: danh sách bài, trang bài, ô Bài tập của buổi. */
  | "assignments"
  /** M05: chấm bài, bảng điểm, kết quả. */
  | "grading";

export const REALTIME_TOPICS: readonly RealtimeTopic[] = [
  "notifications",
  "admissions",
  "absences",
  "attendance",
  "schedule",
  "membership",
  "documents",
  "feedback",
  "classes",
  "integration",
  "program",
  "assignments",
  "grading",
];

/** Tiền tố khóa i18n của từng nhóm (giữ nguyên khóa đã có từ M02–M04). */
export const MESSAGE_PREFIX = {
  m02: "m02AdmissionsNotify_",
  m03Schedule: "m03ScheduleNotify_",
  m03Attendance: "m03AttendanceNotify_",
  m04: "m04Notify_",
  m05: "m05Notify_",
  integration: "integrationNotify_",
} as const;

type Group = keyof typeof MESSAGE_PREFIX;

export type KindSpec = {
  group: Group;
  tone: NotificationTone;
  topics: readonly RealtimeTopic[];
};

const spec = (
  group: Group,
  tone: NotificationTone,
  ...topics: RealtimeTopic[]
): KindSpec => ({ group, tone, topics });

const requestKinds = (["pause", "return", "withdraw"] as const).flatMap(
  (kind) =>
    [
      [
        `request_submitted_${kind}`,
        spec("m03Schedule", "important", "membership"),
      ],
      [
        `request_approved_${kind}`,
        spec("m03Schedule", "positive", "membership", "classes"),
      ],
      [
        `request_rejected_${kind}`,
        spec("m03Schedule", "negative", "membership"),
      ],
    ] as const,
);

export const NOTIFICATION_KINDS: Readonly<Record<string, KindSpec>> = {
  // M02 tuyển sinh, lớp
  application_new: spec("m02", "important", "admissions"),
  application_stale: spec("m02", "silent", "admissions"),
  class_completed: spec("m02", "info", "classes"),
  class_completed_cancelled: spec("m02", "info", "classes"),
  invitation_accepted: spec("m02", "positive", "admissions"),
  invitation_declined: spec("m02", "negative", "admissions"),
  invitation_expired: spec("m02", "negative", "admissions"),
  waitlist_seat_available: spec("m02", "important", "admissions"),
  waitlist_stale: spec("m02", "silent", "admissions"),
  // M03 lịch học, học viên
  lessons_published: spec("m03Schedule", "info", "schedule"),
  lesson_rescheduled: spec("m03Schedule", "important", "schedule"),
  lesson_cancelled: spec("m03Schedule", "important", "schedule"),
  lesson_restored: spec("m03Schedule", "info", "schedule"),
  lesson_reminder: spec("m03Schedule", "silent", "schedule"),
  lesson_starting_soon: spec("m03Schedule", "important", "schedule"),
  lesson_link_missing: spec("m03Schedule", "important", "schedule"),
  lesson_location_missing: spec("m03Schedule", "important", "schedule"),
  membership_paused: spec("m03Schedule", "info", "membership", "classes"),
  membership_returned: spec("m03Schedule", "info", "membership", "classes"),
  membership_withdrawn: spec("m03Schedule", "info", "membership", "classes"),
  ...Object.fromEntries(requestKinds),
  seat_released: spec("m03Schedule", "info", "admissions", "membership"),
  pause_long: spec("m03Schedule", "info", "membership"),
  // M03 báo vắng, điểm danh, đối soát
  absence_submitted: spec("m03Attendance", "important", "absences"),
  absence_edited: spec("m03Attendance", "info", "absences"),
  absence_withdrawn: spec("m03Attendance", "info", "absences"),
  absence_needs_reconfirm: spec("m03Attendance", "important", "absences"),
  absence_reconfirm: spec("m03Attendance", "important", "absences"),
  absence_approved: spec("m03Attendance", "positive", "absences"),
  absence_rejected: spec("m03Attendance", "negative", "absences"),
  attendance_recorded: spec("m03Attendance", "info", "attendance"),
  attendance_corrected: spec("m03Attendance", "info", "attendance"),
  attendance_voided: spec("m03Attendance", "info", "attendance"),
  dispute_opened: spec("m03Attendance", "important", "absences", "attendance"),
  dispute_withdrawn: spec("m03Attendance", "info", "absences", "attendance"),
  dispute_resolved_changed: spec("m03Attendance", "positive", "attendance"),
  dispute_resolved_unchanged: spec("m03Attendance", "info", "attendance"),
  attendance_due: spec("m03Attendance", "important", "attendance"),
  attendance_warning: spec("m03Attendance", "negative", "attendance"),
  // M04 tài liệu, nhận xét buổi học (ADR 0013), lưu trữ
  document_shared: spec("m04", "info", "documents"),
  lesson_feedback_sent: spec("m04", "positive", "feedback"),
  lesson_feedback_updated: spec("m04", "info", "feedback"),
  object_rejected: spec("m04", "negative", "documents"),
  object_failed: spec("m04", "negative", "documents"),
  quota_80: spec("m04", "info", "documents"),
  quota_90: spec("m04", "negative", "documents"),
  quota_100: spec("m04", "negative", "documents"),
  // M05 bài tập, bài nộp, chấm điểm (thiết kế M05 mục 12.7)
  assignment_published: spec("m05", "important", "assignments"),
  assignment_due_changed: spec("m05", "important", "assignments"),
  assignment_changed: spec("m05", "important", "assignments"),
  assignment_withdrawn: spec("m05", "info", "assignments"),
  assignment_due_24h: spec("m05", "info", "assignments"),
  assignment_due_1h: spec("m05", "important", "assignments"),
  assignment_publish_failed: spec("m05", "negative", "assignments"),
  submission_resubmit_requested: spec(
    "m05",
    "important",
    "assignments",
    "grading",
  ),
  submission_received: spec("m05", "info", "assignments", "grading"),
  grade_returned: spec("m05", "positive", "grading", "assignments"),
  grade_corrected: spec("m05", "info", "grading", "assignments"),
  grade_dispute_opened: spec("m05", "important", "grading"),
  grade_dispute_resolved: spec("m05", "info", "grading"),
  // Tích hợp Google Meet
  lesson_link_updated: spec("integration", "info", "schedule"),
  google_reconnect_required: spec("integration", "negative", "integration"),
};

/**
 * Tín hiệu ĐỒNG BỘ dữ liệu (category `SYNC`, backend
 * `services/src/m04/shared/live-sync.ts`): không có dòng thông báo — không
 * vào chuông, không toast/âm báo; chỉ làm mới màn hình đang mở theo chủ đề.
 */
export const SYNC_CATEGORY = "SYNC";
export const SYNC_KINDS: Readonly<Record<string, readonly RealtimeTopic[]>> = {
  // Bản soạn đổi: chỉ giáo viên nhận (ADR 0015); cùng màn hình cần làm mới.
  program_draft_changed: ["program"],
  program_changed: ["program"],
  schedule_changed: ["schedule"],
  assignments_changed: ["assignments"],
  grading_changed: ["grading"],
};

export function isSyncSignal(signal: { category: string }) {
  return signal.category === SYNC_CATEGORY;
}

/** Chủ đề cần làm mới cho một tín hiệu đồng bộ (loại lạ: không gì cả). */
export function topicsForSync(kind: string): RealtimeTopic[] {
  return Object.hasOwn(SYNC_KINDS, kind) ? [...SYNC_KINDS[kind]!] : [];
}

/** Loại lạ (backend mới hơn frontend): chữ chung, mức thường, chỉ làm mới chuông. */
const UNKNOWN: KindSpec = { group: "m02", tone: "info", topics: [] };

export function kindSpec(kind: string): KindSpec & { known: boolean } {
  const found = Object.hasOwn(NOTIFICATION_KINDS, kind)
    ? NOTIFICATION_KINDS[kind]
    : undefined;
  return found ? { ...found, known: true } : { ...UNKNOWN, known: false };
}

/** Các chủ đề cần làm mới khi có thông báo loại này (luôn gồm chuông). */
export function topicsForKind(kind: string): RealtimeTopic[] {
  return ["notifications", ...kindSpec(kind).topics];
}

/** Khóa i18n của chữ thông báo; loại lạ dùng chuỗi chung. */
export function messageKey(kind: string) {
  const found = kindSpec(kind);
  return found.known
    ? `${MESSAGE_PREFIX[found.group]}${kind}`
    : "m02AdmissionsNotifyGeneric";
}

const TONE_RANK: Record<NotificationTone, number> = {
  silent: 0,
  info: 1,
  positive: 2,
  important: 3,
  negative: 4,
};

/** Mức cao nhất trong một chùm thông báo (âm báo chỉ phát một lần). */
export function strongestTone(
  tones: Iterable<NotificationTone>,
): NotificationTone {
  let best: NotificationTone = "silent";
  for (const tone of tones) if (TONE_RANK[tone] > TONE_RANK[best]) best = tone;
  return best;
}

export type NotificationParams = {
  className: string | null;
  count: number | null;
  /** M03: giờ bắt đầu buổi (ISO), hiển thị theo múi giờ người xem. */
  startsAt?: string | null;
  /** M04: mã buổi (B003); M05: mã bài tập (BT001). */
  code?: string | null;
};

export type NotificationItem = {
  id: string;
  kind: string;
  params: NotificationParams;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPage = {
  items: NotificationItem[];
  unread: number;
  nextCursor: string | null;
};

type Translate = (
  key: string,
  values?: Record<string, string | number>,
) => string;
type FormatDate = (date: Date, options: Intl.DateTimeFormatOptions) => string;

/** Chữ của một thông báo — dùng chung cho chuông, toast và thông báo màn hình máy. */
export function notificationMessage(
  t: Translate,
  formatDate: FormatDate,
  item: Pick<NotificationItem, "kind" | "params">,
) {
  const values = {
    className: item.params.className ?? t("m02AdmissionsNotifyUnknownClass"),
    count: item.params.count ?? 0,
    time: item.params.startsAt
      ? formatDate(new Date(item.params.startsAt), {
          weekday: "short",
          day: "numeric",
          month: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "",
    code: item.params.code ?? "",
  };
  return t(messageKey(item.kind), values);
}
