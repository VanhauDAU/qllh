"use client";

import { useCallback, type ComponentProps, type ReactNode } from "react";
import { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { LoaderCircle } from "lucide-react";

/** `?tab=…` (hoặc `?` = tab đầu) tính theo trang đang mở; đường dẫn khác giữ nguyên. */
export function resolveQueryHref(pathname: string, href: string) {
  if (!href.startsWith("?")) return href;
  return href === "?" ? pathname : `${pathname}${href}`;
}

/**
 * Đổi query (`?tab=`, `?muc=`) ngay trên trình duyệt, không gọi lại máy chủ.
 * Next.js đồng bộ `pushState`/`replaceState` với `useSearchParams`, nên màn
 * hình client đọc tab từ URL vẫn render lại tức thì; nút Quay lại và link chia
 * sẻ vẫn đúng tab. Chỉ dùng cho màn hình tự đọc tab bằng `useSearchParams`.
 */
export function useQueryNavigate() {
  const pathname = usePathname();
  return useCallback(
    (href: string, options: { replace?: boolean } = {}) => {
      const url = resolveQueryHref(pathname, href);
      if (options.replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
    },
    [pathname],
  );
}

/**
 * Link đổi tab phía client (xem `useQueryNavigate`). Vẫn là thẻ `<a>` thật:
 * Ctrl/⌘/chuột giữa mở tab mới bình thường.
 */
export function QueryLink({
  href,
  replace,
  onClick,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string; replace?: boolean }) {
  const pathname = usePathname();
  const navigate = useQueryNavigate();
  return (
    <a
      {...props}
      href={resolveQueryHref(pathname, href)}
      onClick={(event) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          (props.target && props.target !== "_self")
        )
          return;
        event.preventDefault();
        navigate(href, { replace });
      }}
    />
  );
}

/**
 * Đặt trong `<Link>` của Next: khi link đang chờ máy chủ (tab dựng ở server),
 * đổi biểu tượng thành vòng xoay để người dùng thấy ngay là đã bấm.
 */
export function LinkPendingIcon({ children }: { children?: ReactNode }) {
  const { pending } = useLinkStatus();
  if (!pending) return children;
  return <LoaderCircle aria-hidden className="size-4 animate-spin" />;
}
