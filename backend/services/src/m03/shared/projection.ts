/**
 * Đọc lịch của học viên chỉ qua hàm SECURITY DEFINER (M03-D08): học viên không
 * có quyền SELECT trên bảng Lesson. Hàm áp khoảng hiệu lực 8.1 trong SQL và
 * không bao giờ trả link/ghi chú riêng; cipher chỉ có khi join ALLOWED.
 */
import type { Prisma } from "@qllh/database";
import type { LessonMode, MembershipStatus } from "@qllh/domain";
import type { LessonKind, LessonStatus } from "@qllh/domain";
import { readM03Settings } from "./settings";

export type MemberLessonRow = {
  id: string;
  code: string;
  workspaceId: string;
  classId: string;
  membershipId: string;
  membershipStatus: MembershipStatus;
  title: string | null;
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  mode: LessonMode;
  location: string | null;
  hasMeetingLink: boolean;
  kind: LessonKind;
  status: LessonStatus;
  cancelReason: string | null;
  version: number;
};

/** Buổi đã công bố trong [from, to) của mọi membership thuộc `app.user_id`. */
export function memberLessons(
  tx: Prisma.TransactionClient,
  from: Date,
  to: Date,
) {
  return tx.$queryRaw<MemberLessonRow[]>`
    SELECT * FROM member_lessons(${from}::timestamptz, ${to}::timestamptz)`;
}

/** Các buổi hiện trên lịch; lịch sử của buổi đã ẩn vẫn dùng memberLessons. */
export function memberScheduleLessons(
  tx: Prisma.TransactionClient,
  from: Date,
  to: Date,
) {
  return tx.$queryRaw<MemberLessonRow[]>`
    SELECT * FROM member_schedule_lessons(${from}::timestamptz, ${to}::timestamptz)`;
}

export const joinOutcomes = [
  "ALLOWED",
  "NOT_FOUND",
  "ACCOUNT_INACTIVE",
  "WORKSPACE_INACTIVE",
  "CLASS_INACTIVE",
  "MEMBERSHIP_INACTIVE",
  "LESSON_INACTIVE",
  "IN_PERSON",
  "NOT_OPEN",
  "CLOSED",
  "NO_LINK",
] as const;
export type JoinOutcome = (typeof joinOutcomes)[number];

export type MemberJoinRow = {
  outcome: JoinOutcome;
  lessonId: string | null;
  workspaceId: string | null;
  classId: string | null;
  membershipId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  opensAt: Date | null;
  closesAt: Date | null;
  timezone: string | null;
  mode: LessonMode | null;
  location: string | null;
  cipher: Uint8Array | null;
  keyVersion: number | null;
};

/** Kiểm tra join theo thứ tự mục 8.5 bằng giờ database; cửa sổ theo cấu hình Admin. */
export async function memberLessonJoin(
  tx: Prisma.TransactionClient,
  lessonId: string,
) {
  const settings = await readM03Settings(tx, [
    "schedule.join_open_before_minutes",
    "schedule.join_close_after_minutes",
  ]);
  const [row] = await tx.$queryRaw<MemberJoinRow[]>`
    SELECT * FROM member_lesson_join(${lessonId},
      ${settings["schedule.join_open_before_minutes"]}::integer,
      ${settings["schedule.join_close_after_minutes"]}::integer)`;
  return row!;
}
