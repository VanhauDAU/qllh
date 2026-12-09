"use client";

import { createContext, useContext, useEffect } from "react";

/** `true` khi đang ở bên trong khung cổng (sidebar/header của layout). */
export const PortalShellContext = createContext(false);

/**
 * Khung nằm ở layout nên không dựng lại khi chuyển trang phía client. Nếu phiên
 * hết hạn giữa chừng, trang chủ cổng trả về form đăng nhập nhưng khung cũ (tên,
 * ảnh người dùng) vẫn còn: tải lại toàn trang để server dựng trang khách sạch.
 */
export function LeaveStaleShell() {
  const insideShell = useContext(PortalShellContext);
  useEffect(() => {
    if (insideShell) window.location.reload();
  }, [insideShell]);
  return null;
}
