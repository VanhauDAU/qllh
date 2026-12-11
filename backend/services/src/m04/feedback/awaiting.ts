/**
 * "Buổi chờ nhận xét" (ADR 0013): một định nghĩa duy nhất cho trang chủ giáo
 * viên và trang Cần nhận xét. Buổi đã kết thúc trong `AWAITING_FEEDBACK_DAYS`
 * ngày, đã lưu điểm danh, lớp còn ACTIVE/COMPLETED, và còn học viên có mặt /
 * đi muộn chưa nhận được nhận xét đã gửi. Học viên vắng không bắt buộc có
 * nhận xét. Buổi chưa lưu điểm danh thuộc việc "chưa điểm danh", không tính ở đây.
 * Không import M03 để trang chủ (M03) dùng được mà không tạo vòng phụ thuộc.
 */
import { Prisma } from "@qllh/database";

export const AWAITING_FEEDBACK_DAYS = 14;

type Tx = Prisma.TransactionClient;

export type AwaitingFeedbackLesson = {
  lessonId: string;
  classId: string;
  /** Số học viên có mặt/đi muộn chưa có nhận xét đã gửi. */
  missing: number;
  startsAt: Date;
};

function awaitingSql(workspaceId: string, now: Date) {
  const from = new Date(now.getTime() - AWAITING_FEEDBACK_DAYS * 86_400_000);
  return Prisma.sql`
    SELECT l.id AS "lessonId", l."classId", l."startsAt",
      count(*)::int AS missing
    FROM "Lesson" l
    JOIN "Classroom" c ON c.id = l."classId"
    JOIN "AttendanceRoster" r ON r."lessonId" = l.id AND r.eligible
    JOIN "Attendance" a ON a."rosterId" = r.id AND a."voidedAt" IS NULL
      AND a.status IN ('PRESENT', 'LATE')
    WHERE l."workspaceId" = ${workspaceId}
      AND l.status IN ('SCHEDULED', 'COMPLETED')
      AND l."attendanceVersion" > 0
      AND l."endsAt" <= ${now} AND l."endsAt" >= ${from}
      AND c.status IN ('ACTIVE', 'COMPLETED')
      AND NOT EXISTS (
        SELECT 1 FROM "LessonFeedback" f
        WHERE f."lessonId" = l.id AND f."membershipId" = r."membershipId"
          AND f."sentAt" IS NOT NULL)
    GROUP BY l.id, l."classId", l."startsAt"`;
}

/** Danh sách buổi chờ nhận xét (cũ nhất trước). */
export function awaitingFeedbackLessons(
  tx: Tx,
  workspaceId: string,
  now: Date,
) {
  return tx.$queryRaw<AwaitingFeedbackLesson[]>`
    ${awaitingSql(workspaceId, now)} ORDER BY l."startsAt" ASC, l.id`;
}

/** Số buổi chờ nhận xét và mốc cũ nhất (trang chủ). */
export async function awaitingFeedbackSummary(
  tx: Tx,
  workspaceId: string,
  now: Date,
) {
  const [row] = await tx.$queryRaw<
    Array<{ count: number; oldest: Date | null }>
  >`
    SELECT count(*)::int AS count, min(x."startsAt") AS oldest
    FROM (${awaitingSql(workspaceId, now)}) x`;
  return { count: row?.count ?? 0, oldest: row?.oldest ?? null };
}
