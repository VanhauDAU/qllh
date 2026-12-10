/**
 * Job hằng ngày của M03 (thiết kế M03 mục 14), chạy lúc 06:35 giờ Việt Nam:
 * - Nhắc giáo viên học viên tạm nghỉ lâu (mỗi `student.pause_reminder_days`
 *   ngày một lần, khóa dedupe theo bucket nên chạy bù không trùng).
 * - Dọn `LessonJoinEvent` quá 180 ngày.
 * - Sinh thêm buổi cho lịch chạy liên tục (M02 Q16, `extendOpenRecurrences`).
 *
 * Chưa làm ở đây (phụ thuộc phần điểm danh chưa có): cảnh báo chuyên cần,
 * nhắc điểm danh, dọn `AttendanceDraft` (bảng chỉ giáo viên ghi được).
 */
import { writeOutbox } from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import { M03_EVENTS } from "../shared/events";
import { readM03Setting } from "../shared/settings";
import { extendOpenRecurrences } from "../schedule/rolling";
import { scan, system } from "./common";

const DAY = 86_400_000;
export const JOIN_EVENT_RETENTION_DAYS = 180;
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
    lessonsExtended: 0,
    failed: 0,
  };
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
