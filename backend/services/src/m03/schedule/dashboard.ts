/**
 * Số liệu cho trang Tổng quan của giáo viên: việc đang chờ (điểm danh, nhận
 * xét buổi học, báo vắng, đối soát, yêu cầu của học viên), mốc giờ các buổi đã dạy
 * cho lịch hoạt động và mốc ghi danh/đơn đăng ký trong 90 ngày để vẽ biểu đồ.
 * Chỉ đọc trong workspace của giáo viên (RLS tenant), không trả dữ liệu cá
 * nhân của học viên — chỉ mốc thời gian và số đếm.
 */
import { dbNow, teacherTransaction, type M02Actor } from "../../m02/shared";
import { awaitingFeedbackSummary } from "../../m04/feedback/awaiting";

const DAY = 86_400_000;
/** Cửa sổ biểu đồ ghi danh (ngày). */
export const TEACHER_HOME_TREND_DAYS = 90;
/**
 * Trần số mốc trả về cho biểu đồ (đủ cho mọi workspace thực tế). Lấy mới nhất
 * trước để nếu có cắt thì chỉ mất phần cũ ở đầu biểu đồ, không mất hôm nay.
 */
const TREND_LIMIT = 5000;
/** Lịch hoạt động tối đa 26 tuần, khớp giới hạn trang hiển thị. */
const ACTIVITY_MAX_DAYS = 26 * 7;
/** Lớp còn điểm danh được — giống chặn của `saveLessonAttendance`. */
const ATTENDANCE_CLASS = {
  status: { in: ["ACTIVE", "COMPLETED"] as ("ACTIVE" | "COMPLETED")[] },
};

export type TeacherHomeInsightsInput = {
  /** Đầu khoảng lịch hoạt động (đã quy về 00:00 theo múi giờ người xem). */
  activityFrom: Date;
  /** Cuối khoảng lịch hoạt động, không gồm mốc này. */
  activityTo: Date;
};

export async function teacherHomeInsights(
  actor: M02Actor,
  input: TeacherHomeInsightsInput,
) {
  const activityTo = input.activityTo;
  const activityFrom = new Date(
    Math.max(
      input.activityFrom.getTime(),
      activityTo.getTime() - ACTIVITY_MAX_DAYS * DAY,
    ),
  );
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const trendFrom = new Date(now.getTime() - TEACHER_HOME_TREND_DAYS * DAY);
      const unmarked = {
        workspaceId,
        status: {
          in: ["SCHEDULED", "COMPLETED"] as ("SCHEDULED" | "COMPLETED")[],
        },
        startsAt: { lte: now },
        attendanceVersion: 0,
        classroom: ATTENDANCE_CLASS,
      };
      const [
        unmarkedCount,
        unmarkedOldest,
        awaitingFeedback,
        pendingAbsences,
        openDisputes,
        pendingRequests,
        activity,
        joins,
        applications,
      ] = await Promise.all([
        tx.lesson.count({ where: unmarked }),
        tx.lesson.findFirst({
          where: unmarked,
          orderBy: { startsAt: "asc" },
          select: { startsAt: true },
        }),
        awaitingFeedbackSummary(tx, workspaceId, now),
        tx.absenceRequest.count({ where: { workspaceId, status: "PENDING" } }),
        tx.attendanceDispute.count({ where: { workspaceId, status: "OPEN" } }),
        tx.membershipRequest.count({
          where: { workspaceId, status: "PENDING" },
        }),
        // Lịch hoạt động chỉ cần mốc giờ, không cần cả dòng buổi học.
        tx.lesson.findMany({
          where: {
            workspaceId,
            status: { in: ["SCHEDULED", "COMPLETED"] },
            startsAt: { gte: activityFrom, lt: activityTo },
            endsAt: { lte: now },
          },
          select: { startsAt: true },
        }),
        tx.membership.findMany({
          where: { workspaceId, joinedAt: { gte: trendFrom, lte: now } },
          select: { joinedAt: true },
          orderBy: { joinedAt: "desc" },
          take: TREND_LIMIT,
        }),
        tx.application.findMany({
          where: {
            workspaceId,
            submittedAt: { gte: trendFrom, lte: now },
            // Giống `getAdmissionOverview`: đơn chưa xác minh email chưa tính.
            status: { not: "UNVERIFIED" },
          },
          select: { submittedAt: true },
          orderBy: { submittedAt: "desc" },
          take: TREND_LIMIT,
        }),
      ]);
      return {
        now,
        unmarkedLessons: {
          count: unmarkedCount,
          oldest: unmarkedOldest?.startsAt ?? null,
        },
        /** Buổi chờ nhận xét (ADR 0013) — cùng định nghĩa với trang Cần nhận xét. */
        lessonsAwaitingFeedback: awaitingFeedback,
        pendingAbsences,
        openDisputes,
        pendingRequests,
        activity: activity.map((row) => row.startsAt),
        joins: joins.map((row) => row.joinedAt),
        applications: applications.map((row) => row.submittedAt),
      };
    },
  );
}
