/**
 * Worker M04 (M04-07, thiết kế 12.6, 14): thông báo web/email cho mọi sự kiện
 * M04 và lượt mỗi phút đăng nhật ký hẹn giờ. `backend/src/index.ts` nối các
 * hàm này vào pg-boss; xác minh tệp/dọn/đối soát ở `../storage/jobs`.
 */
export {
  M04_NOTIFICATION_KINDS,
  m04EmailsForOutbox,
  m04NotificationsForOutbox,
  formatStorageBytes,
  type M04Email,
  type M04NotificationKind,
} from "./dispatch";
export {
  emitShareStarts,
  JOURNAL_PUBLISH_BATCH,
  M04_WORKER_QUEUES,
  runM04JournalPublish,
} from "./jobs";
