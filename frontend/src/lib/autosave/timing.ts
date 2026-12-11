/**
 * Nhịp tự lưu dùng chung cho mọi ô soạn văn bản của M04 (giáo án, tổng quan
 * lớp, nhận xét theo buổi):
 * - Ngừng gõ `AUTOSAVE_IDLE_MS` thì lưu — đủ dài để không gửi giữa hai từ,
 *   đủ ngắn để đóng tab ngay sau khi gõ vẫn kịp (còn cảnh báo beforeunload).
 * - Gõ liên tục không nghỉ thì cứ `AUTOSAVE_MAX_WAIT_MS` lưu một lần.
 * - Rời khung soạn (blur), ẩn tab/thu nhỏ app, rời màn: lưu ngay (nơi dùng
 *   gắn `onBlur`, lắng nghe `visibilitychange`).
 * - Nội dung giống bản đã lưu (gõ rồi xóa) thì không gửi.
 */
export const AUTOSAVE_IDLE_MS = 1500;
export const AUTOSAVE_MAX_WAIT_MS = 10_000;

/** Thời gian chờ trước lần lưu kế tiếp, tính từ lúc bắt đầu có thay đổi chưa lưu. */
export function autosaveDelay(dirtySince: number, now: number) {
  return Math.max(
    0,
    Math.min(AUTOSAVE_IDLE_MS, dirtySince + AUTOSAVE_MAX_WAIT_MS - now),
  );
}

/** Focus rời hẳn khung chứa (không phải chuyển sang ô khác bên trong). */
export function focusLeftContainer(event: {
  currentTarget: Element;
  relatedTarget: EventTarget | null;
}) {
  const next = event.relatedTarget as Node | null;
  return !(next && event.currentTarget.contains(next));
}
