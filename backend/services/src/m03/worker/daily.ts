/**
 * Job hằng ngày của M03 (thiết kế M03 mục 14), chạy lúc 06:35 giờ Việt Nam:
 * - Nhắc giáo viên học viên tạm nghỉ lâu (mỗi `student.pause_reminder_days`
 *   ngày một lần, khóa dedupe theo bucket nên chạy bù không trùng).
 * - Dọn `LessonJoinEvent` quá 180 ngày.
 * - Cảnh báo chuyên cần (ATTENDANCE-050, mục 8.10): chỉ khi học viên VỪA vượt
 *   ngưỡng — có cảnh báo khi tính mọi kết quả, nhưng không có khi bỏ các kết
 *   quả lưu/sửa trong 24 giờ qua. Dedupe `membershipId + ngày`.
 * - Dọn `AttendanceDraft` của buổi đã hủy quá 30 ngày.
 * - Sinh thêm buổi cho lịch chạy liên tục (M02 Q16, `extendOpenRecurrences`).
 *
 * Nhắc giáo viên điểm danh 30 phút/24 giờ nằm ở sweeper `reminders.ts`.
 */
import { writeOutbox } from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import { M03_EVENTS } from "../shared/events";
import { readM03Setting, readM03Settings } from "../shared/settings";
import {
  attendanceWarning,
  type AttendanceMark,
  type AttendanceWarnSettings,
} from "../attendance/reports";
import { extendOpenRecurrences } from "../schedule/rolling";
import { scan, system } from "./common";

const DAY = 86_400_000;
export const JOIN_EVENT_RETENTION_DAYS = 180;
export const DRAFT_RETENTION_DAYS = 30;
const BATCH = 500;

/** Bucket nhắc: số chu kỳ `days` ngày kể từ lúc bắt đầu tạm nghỉ. */
export function pauseBucket(pausedSince: Date, now: Date, days: number) {
  return Math.floor((now.getTime() - pausedSince.getTime()) / (days * DAY));
}

async function workspaceIds(requestId: string) {
  const rows = await scan(requestId, (tx) =>
    tx.workspaceUsage.findMany({ select: { workspaceId: true } }),
  );
  return rows.map((row) => row.workspaceId);
}

export async function runM03DailyJobs(at?: Date) {
  const { now, days } = await scan("m03-daily", async (tx) => ({
    now: at ?? (await dbNow(tx)),
    days: await readM03Setting(tx, "student.pause_reminder_days"),
  }));
  const requestId = `m03-daily:${now.toISOString().slice(0, 10)}`;
  const result = {
    pauseReminders: 0,
    joinEventsDeleted: 0,
    attendanceWarnings: 0,
    draftsDeleted: 0,
    lessonsExtended: 0,
    failed: 0,
  };
  const day = now.toISOString().slice(0, 10);
  const draftCutoff = new Date(now.getTime() - DRAFT_RETENTION_DAYS * DAY);
  const pauseCutoff = new Date(now.getTime() - days * DAY);
  const joinCutoff = new Date(now.getTime() - JOIN_EVENT_RETENTION_DAYS * DAY);

  for (const workspaceId of await workspaceIds(requestId)) {
    try {
      result.pauseReminders += await system(
        workspaceId,
        requestId,
        async (tx) => {
          const paused = await tx.membership.findMany({
            where: {
              workspaceId,
              status: "PAUSED",
              pausedSince: { lte: pauseCutoff },
              OR: [
                { lastPauseReminderAt: null },
                { lastPauseReminderAt: { lte: pauseCutoff } },
              ],
            },
            select: { id: true, classId: true, pausedSince: true },
            take: BATCH,
          });
          let sent = 0;
          for (const row of paused) {
            const bucket = pauseBucket(row.pausedSince!, now, days);
            const dedupeKey = `${M03_EVENTS.pauseLongReminder}:${row.id}:${bucket}`;
            const exists = await tx.outboxEvent.findUnique({
              where: { dedupeKey },
              select: { id: true },
            });
            if (!exists) {
              await writeOutbox(tx, {
                type: M03_EVENTS.pauseLongReminder,
                dedupeKey,
                payload: {
                  workspaceId,
                  classId: row.classId,
                  membershipId: row.id,
                  days: bucket * days,
                },
              });
              sent += 1;
            }
            await tx.membership.update({
              where: { id: row.id },
              data: { lastPauseReminderAt: now },
            });
          }
          return sent;
        },
      );
      result.joinEventsDeleted += await system(
        workspaceId,
        requestId,
        async (tx) =>
          (
            await tx.lessonJoinEvent.deleteMany({
              where: { workspaceId, clickedAt: { lt: joinCutoff } },
            })
          ).count,
      );
      result.attendanceWarnings += await system(workspaceId, requestId, (tx) =>
        attendanceWarnings(tx, workspaceId, now, day),
      );
      result.draftsDeleted += await system(
        workspaceId,
        requestId,
        async (tx) =>
          (
            await tx.attendanceDraft.deleteMany({
              where: {
                workspaceId,
                lesson: {
                  status: "CANCELLED",
                  cancelledAt: { lt: draftCutoff },
                },
              },
            })
          ).count,
      );
    } catch {
      // Một workspace lỗi không chặn các workspace khác; lượt sau chạy lại.
      result.failed += 1;
    }
    try {
      result.lessonsExtended += await system(workspaceId, requestId, (tx) =>
        extendOpenRecurrences(tx, { workspaceId, now }),
      );
    } catch {
      result.failed += 1;
    }
  }
  return result;
}

type Tx = Parameters<Parameters<typeof system>[2]>[0];

/**
 * Ghi outbox cảnh báo chuyên cần cho học viên ACTIVE (lớp ACTIVE) vừa vượt
 * ngưỡng. Kết quả hợp lệ = chưa vô hiệu, roster đủ điều kiện, buổi chưa hủy.
 * Không đổi membership; chỉ báo cho giáo viên (N22).
 */
async function attendanceWarnings(
  tx: Tx,
  workspaceId: string,
  now: Date,
  day: string,
) {
  const settings: AttendanceWarnSettings = await readM03Settings(tx, [
    "attendance.warn_rate_percent",
    "attendance.warn_min_recorded",
    "attendance.warn_consecutive_unexcused",
  ]);
  const rows = await tx.attendance.findMany({
    where: {
      workspaceId,
      voidedAt: null,
      roster: {
        eligible: true,
        lesson: { status: { not: "CANCELLED" } },
        membership: { status: "ACTIVE", classroom: { status: "ACTIVE" } },
      },
    },
    select: {
      status: true,
      recordedAt: true,
      roster: {
        select: {
          membershipId: true,
          membership: { select: { classId: true } },
          lesson: { select: { startsAt: true } },
        },
      },
    },
  });
  const byMember = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = byMember.get(row.roster.membershipId) ?? [];
    list.push(row);
    byMember.set(row.roster.membershipId, list);
  }
  const recent = new Date(now.getTime() - DAY);
  let sent = 0;
  for (const [membershipId, list] of byMember) {
    list.sort(
      (a, b) =>
        a.roster.lesson.startsAt.getTime() - b.roster.lesson.startsAt.getTime(),
    );
    const marks = list.map((row) => row.status as AttendanceMark);
    if (!attendanceWarning(marks, settings)) continue;
    const before = list
      .filter((row) => row.recordedAt < recent)
      .map((row) => row.status as AttendanceMark);
    if (attendanceWarning(before, settings)) continue;
    const dedupeKey = `${M03_EVENTS.attendanceWarning}:${membershipId}:${day}`;
    const exists = await tx.outboxEvent.findUnique({
      where: { dedupeKey },
      select: { id: true },
    });
    if (exists) continue;
    await writeOutbox(tx, {
      type: M03_EVENTS.attendanceWarning,
      dedupeKey,
      payload: {
        workspaceId,
        classId: list[0]!.roster.membership.classId,
        membershipId,
      },
    });
    sent += 1;
  }
  return sent;
}
