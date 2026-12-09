import type { FormEvent } from "react";

/**
 * Dùng thay cho `<form action={fn}>`: React 19 tự xóa trắng form sau action,
 * kể cả khi gửi lỗi, khiến người dùng phải nhập lại. Ở đây form giữ nguyên dữ
 * liệu; trả về true từ `fn` để xóa form khi đã thành công.
 */
export function submitForm(
  fn: (form: FormData) => Promise<boolean | void> | boolean | void,
) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    void Promise.resolve(fn(new FormData(element))).then((reset) => {
      if (reset === true) element.reset();
    });
  };
}
