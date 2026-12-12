"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Thuộc tính cho nút gửi của biểu mẫu nhạy cảm (mật khẩu, TOTP, token, thông tin
 * cá nhân…).
 *
 * Trước khi React hydrate xong, `onSubmit` chưa chạy nên trình duyệt tự gửi
 * biểu mẫu; khóa nút gửi chặn cả bấm chuột lẫn phím Enter. Biểu mẫu vẫn phải có
 * `method="post"`: đó mới là lớp bảo đảm dữ liệu không bao giờ lên URL.
 *
 * `data-hydrating` giữ nguyên vẻ ngoài của nút trong lúc chờ (globals.css), để
 * nút không mờ rồi sáng lại mỗi lần tải trang.
 */
export function useSubmitGuard(blocked = false) {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return {
    disabled: blocked || !hydrated,
    "data-hydrating": hydrated ? undefined : "",
  };
}
