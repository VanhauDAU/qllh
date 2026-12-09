import type { Theme } from "@qllh/domain";

/** Lưu lựa chọn giao diện vào cookie và áp dụng ngay, không cần tải lại. */
export function applyTheme(value: Theme) {
  document.cookie = `theme=${value};path=/;max-age=31536000;samesite=lax`;
  document.documentElement.dataset.theme = value;
  document.documentElement.classList.toggle(
    "dark",
    value === "dark" ||
      (value === "system" &&
        matchMedia("(prefers-color-scheme: dark)").matches),
  );
}
