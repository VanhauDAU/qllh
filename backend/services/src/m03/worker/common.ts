/**
 * Phần dùng chung của worker M03 (thiết kế M03 mục 12.3, 14): ngữ cảnh
 * SYSTEM, người nhận, định dạng giờ cho email.
 *
 * Email không bao giờ chứa link họp, ghi chú nội bộ hay token (NOTIFY-011):
 * chỉ có link tới trang trong QLLH (phải đăng nhập).
 */
import {
  actorTransaction,
  m02ContextTransaction,
  type Prisma,
} from "@qllh/database";

export type Tx = Prisma.TransactionClient;
export type OutboxLike = { id: string; type: string; payload: unknown };

export type M03Email = { to: string; subject: string; text: string };

export const appUrl = () =>
  process.env.BETTER_AUTH_URL ?? "http://localhost:3000";

/** Worker xử lý trong một workspace (RLS: SYSTEM có workspace). */
export function system<T>(
  workspaceId: string,
  requestId: string,
  work: (tx: Tx) => Promise<T>,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId },
    work,
  );
}

/** Quét xuyên workspace: chỉ đọc (Lesson, WorkspaceUsage). */
export function scan<T>(requestId: string, work: (tx: Tx) => Promise<T>) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId: "", requestId },
    work,
  );
}

export function payloadOf(event: OutboxLike) {
  return (event.payload ?? {}) as Record<string, unknown>;
}

export const str = (value: unknown) => (typeof value === "string" ? value : "");

export const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

export type Recipient = { userId: string; email: string };

export type Locale = "vi" | "en" | "zh-CN";
export const LOCALES: readonly Locale[] = ["vi", "en", "zh-CN"];

/**
 * Locale email của một người dùng: đọc `UserProfile` dưới quyền chính họ
 * (SYSTEM không đọc hồ sơ). Chưa có hồ sơ/locale lạ → gửi cả ba ngôn ngữ.
 */
export async function userLocales(
  userId: string,
  requestId: string,
): Promise<readonly Locale[]> {
  const profile = await actorTransaction(
    { id: userId, role: "STUDENT", requestId },
    (tx) =>
      tx.userProfile.findUnique({
        where: { userId },
        select: { locale: true },
      }),
  );
  const value = profile?.locale;
  return value === "vi" || value === "en" || value === "zh-CN"
    ? [value]
    : LOCALES;
}

/**
 * Học viên của lớp có membership ở các trạng thái cho trước và tài khoản còn
 * hoạt động. Trạng thái đọc lúc gửi (recheck), không lúc phát sự kiện.
 */
export async function classStudents(
  tx: Tx,
  workspaceId: string,
  classId: string,
  statuses: readonly ("ACTIVE" | "PAUSED")[],
): Promise<Recipient[]> {
  const rows = await tx.membership.findMany({
    where: { workspaceId, classId, status: { in: [...statuses] } },
    select: {
      student: {
        select: { user: { select: { id: true, email: true, status: true } } },
      },
    },
  });
  const seen = new Map<string, Recipient>();
  for (const row of rows) {
    const user = row.student.user;
    if (user && user.status === "ACTIVE")
      seen.set(user.id, { userId: user.id, email: user.email });
  }
  return [...seen.values()];
}

/** Học viên của một membership (tài khoản còn hoạt động). */
export async function membershipStudent(
  tx: Tx,
  workspaceId: string,
  membershipId: string,
) {
  const row = await tx.membership.findFirst({
    where: { workspaceId, id: membershipId },
    select: {
      id: true,
      classId: true,
      status: true,
      studentId: true,
      classroom: { select: { name: true } },
      student: {
        select: { user: { select: { id: true, email: true, status: true } } },
      },
    },
  });
  if (!row) return null;
  const user = row.student.user;
  return {
    membershipId: row.id,
    classId: row.classId,
    studentId: row.studentId,
    status: row.status,
    className: row.classroom.name,
    user:
      user && user.status === "ACTIVE"
        ? { userId: user.id, email: user.email }
        : null,
  };
}

/**
 * Chủ workspace (giáo viên). Thông báo giáo viên chỉ là web (chuông), nên vẫn
 * ghi khi tài khoản chưa kích hoạt/đang khóa để thấy lại khi vào; bỏ qua tài
 * khoản đã/đang xóa.
 */
export async function workspaceOwner(tx: Tx, workspaceId: string) {
  const row = await tx.workspace.findUnique({
    where: { id: workspaceId },
    select: { owner: { select: { id: true, email: true, status: true } } },
  });
  return row &&
    row.owner.status !== "DELETED" &&
    row.owner.status !== "DELETION_PENDING"
    ? { userId: row.owner.id, email: row.owner.email }
    : null;
}

/**
 * Ngày giờ buổi học theo múi giờ của lớp, hai dòng Việt/Trung như email M02.
 * Ví dụ: "Thứ Sáu, 11/12/2026 · 21:30–23:00 (giờ Asia/Ho_Chi_Minh)".
 */
export function lessonWhen(
  lesson: { startsAt: Date; endsAt: Date; timezone: string },
  locale: "vi-VN" | "en-GB" | "zh-CN" = "vi-VN",
) {
  const day = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: lesson.timezone,
  }).format(lesson.startsAt);
  const time = (date: Date) =>
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: lesson.timezone,
    }).format(date);
  const zone =
    locale === "vi-VN"
      ? `giờ ${lesson.timezone}`
      : locale === "en-GB"
        ? `${lesson.timezone} time`
        : `${lesson.timezone} 时间`;
  return `${day} · ${time(lesson.startsAt)}–${time(lesson.endsAt)} (${zone})`;
}

/** Nơi học, không bao giờ in link họp. */
export function lessonPlace(lesson: {
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
}) {
  if (lesson.mode === "ONLINE")
    return "Trực tuyến — vào lớp từ trang Lịch học. / 线上课程，请在课表页面进入课堂。";
  return lesson.location?.trim()
    ? `Học trực tiếp tại / 线下地点: ${lesson.location.trim()}`
    : "Học trực tiếp / 线下课程";
}

export type LessonFacts = {
  id: string;
  code: string;
  classId: string;
  title: string | null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  status: "DRAFT" | "SCHEDULED" | "CANCELLED" | "COMPLETED";
  version: number;
  cancelReason: string | null;
};

export const lessonFactsSelect = {
  id: true,
  code: true,
  classId: true,
  title: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  mode: true,
  location: true,
  status: true,
  version: true,
  cancelReason: true,
} satisfies Prisma.LessonSelect;

/** Ghi thông báo web (bỏ qua trùng theo outboxEventId + userId + kind). */
export async function notify(
  tx: Tx,
  input: {
    eventId: string;
    workspaceId: string;
    category: "SCHEDULE" | "STUDENT" | "ATTENDANCE";
    kind: string;
    targetType:
      | "Lesson"
      | "LessonAttendance"
      | "Membership"
      | "MembershipRequest"
      | "Classroom"
      | "AbsenceRequest"
      | "AttendanceDispute";
    targetId: string;
    userIds: readonly string[];
    params: Record<string, unknown>;
  },
) {
  if (!input.userIds.length || !input.targetId) return 0;
  const created = await tx.notification.createMany({
    data: input.userIds.map((userId) => ({
      userId,
      workspaceId: input.workspaceId,
      category: input.category,
      kind: input.kind,
      targetType: input.targetType,
      targetId: input.targetId,
      params: input.params as Prisma.InputJsonObject,
      outboxEventId: input.eventId,
    })),
    skipDuplicates: true,
  });
  return created.count;
}
