/**
 * Số liệu cho trang Tổng quan của giáo viên: việc đang chờ (điểm danh, nhật ký
 * buổi học, báo vắng, đối soát) và mốc ghi danh/đơn đăng ký trong 90 ngày để
 * vẽ biểu đồ. Chỉ đọc trong workspace của giáo viên (RLS tenant), không trả
 * dữ liệu cá nhân của học viên — chỉ mốc thời gian.
 */
import { dbNow, teacherTransaction, type M02Actor } from "../../m02/shared";

const DAY = 86_400_000;
/** Cửa sổ biểu đồ ghi danh (ngày). */
export const TEACHER_HOME_TREND_DAYS = 90;
/** Chỉ nhắc viết nhật ký cho buổi đã dạy trong khoảng này (ngày). */
const JOURNAL_LOOKBACK_DAYS = 30;
/** Trần số mốc trả về cho biểu đồ (đủ cho mọi workspace thực tế). */
const TREND_LIMIT = 5000;

export async function teacherHomeInsights(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const trendFrom = new Date(now.getTime() - TEACHER_HOME_TREND_DAYS * DAY);
      const journalFrom = new Date(now.getTime() - JOURNAL_LOOKBACK_DAYS * DAY);
      const unmarked = {
        workspaceId,
        status: {
          in: ["SCHEDULED", "COMPLETED"] as ("SCHEDULED" | "COMPLETED")[],
        },
        startsAt: { lte: now },
        attendanceVersion: 0,
      };
      const noJournal = {
        workspaceId,
        status: {
          in: ["SCHEDULED", "COMPLETED"] as ("SCHEDULED" | "COMPLETED")[],
        },
        endsAt: { lte: now, gte: journalFrom },
        OR: [
          { journal: { is: null } },
          { journal: { is: { status: "DRAFT" as const } } },
        ],
      };
      const [
        unmarkedCount,
        unmarkedOldest,
        journalCount,
        journalOldest,
        pendingAbsences,
        openDisputes,
        joins,
        applications,
      ] = await Promise.all([
        tx.lesson.count({ where: unmarked }),
        tx.lesson.findFirst({
          where: unmarked,
          orderBy: { startsAt: "asc" },
          select: { startsAt: true },
        }),
        tx.lesson.count({ where: noJournal }),
        tx.lesson.findFirst({
          where: noJournal,
          orderBy: { startsAt: "asc" },
          select: { startsAt: true },
        }),
        tx.absenceRequest.count({ where: { workspaceId, status: "PENDING" } }),
        tx.attendanceDispute.count({ where: { workspaceId, status: "OPEN" } }),
        tx.membership.findMany({
          where: { workspaceId, joinedAt: { gte: trendFrom, lte: now } },
          select: { joinedAt: true },
          orderBy: { joinedAt: "asc" },
          take: TREND_LIMIT,
        }),
        tx.application.findMany({
          where: { workspaceId, submittedAt: { gte: trendFrom, lte: now } },
          select: { submittedAt: true },
          orderBy: { submittedAt: "asc" },
          take: TREND_LIMIT,
        }),
      ]);
      return {
        now,
        unmarkedLessons: {
          count: unmarkedCount,
          oldest: unmarkedOldest?.startsAt ?? null,
        },
        missingJournals: {
          count: journalCount,
          oldest: journalOldest?.startsAt ?? null,
        },
        pendingAbsences,
        openDisputes,
        joins: joins.map((row) => row.joinedAt),
        applications: applications.map((row) => row.submittedAt),
      };
    },
  );
}
