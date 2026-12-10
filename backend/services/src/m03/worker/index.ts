/**
 * Worker M03 (M03-07): thông báo web + email cho sự kiện M03, sweeper nhắc
 * lịch, job hằng ngày. `backend/src/index.ts` nối các hàm này vào pg-boss.
 */
export const M03_QUEUES = {
  reminders: "m03-reminders",
  daily: "m03-daily",
} as const;

export { m03EmailsForOutbox, m03NotificationsForOutbox } from "./dispatch";
export {
  reminderRange,
  runM03ReminderSweep,
  REMINDER_WINDOW_MINUTES,
  type ReminderGroup,
  type ReminderSweepResult,
} from "./reminders";
export { pauseBucket, runM03DailyJobs } from "./daily";
export { extendOpenRecurrences } from "../schedule/rolling";
export { lessonWhen, lessonPlace, type M03Email } from "./common";
