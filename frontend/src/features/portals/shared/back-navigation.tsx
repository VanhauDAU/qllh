"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Lịch sử điều hướng trong phiên (sessionStorage, chỉ đường dẫn nội bộ + tiêu
 * đề trang). Nút quay lại dùng nó để biết trang trước là trang nào.
 */
type Entry = { path: string; url: string; label?: string };

const KEY = "qllh.nav";
/** Đường dẫn sắp tới thay cho trang hiện tại (xem `useReplaceRoute`). */
const REPLACE_KEY = "qllh.nav.replace";
const EVENT = "qllh:nav";
const LIMIT = 30;

function read(): Entry[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(value) ? (value as Entry[]) : [];
  } catch {
    return [];
  }
}

function write(entries: Entry[]) {
  sessionStorage.setItem(KEY, JSON.stringify(entries.slice(-LIMIT)));
  window.dispatchEvent(new Event(EVENT));
}

/**
 * Ghi lại mỗi lần đổi trang; đổi query trên cùng trang (tab, bộ lọc) chỉ cập
 * nhật trang hiện tại. `replace`: trang mới thay chỗ trang vừa rời (ví dụ trang
 * tạo lớp sau khi lưu), để nút quay lại bỏ qua trang đó.
 */
export function recordNavigation(
  stack: Entry[],
  path: string,
  url: string,
  replace = false,
) {
  const next = stack.map((entry) => ({ ...entry }));
  const last = next.at(-1);
  if (last?.path === path) last.url = url;
  else if (next.at(-2)?.path === path) {
    // Quay về đúng trang trước (nút quay lại hoặc link): bỏ trang vừa rời.
    next.pop();
    next.at(-1)!.url = url;
  } else if (replace && last) next[next.length - 1] = { path, url };
  else next.push({ path, url });
  return next.slice(-LIMIT);
}

/**
 * `router.replace` kèm báo cho lịch sử của nút quay lại: trang hiện tại (ví dụ
 * trang tạo mới vừa lưu xong) không còn là "trang trước" của trang đích.
 */
export function useReplaceRoute() {
  const router = useRouter();
  return useCallback(
    (href: string) => {
      const path = new URL(href, window.location.origin).pathname;
      sessionStorage.setItem(REPLACE_KEY, path);
      router.replace(href);
    },
    [router],
  );
}

export function NavigationTracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    const replacing = sessionStorage.getItem(REPLACE_KEY);
    if (replacing) sessionStorage.removeItem(REPLACE_KEY);
    write(
      recordNavigation(
        read(),
        pathname,
        search ? `${pathname}?${search}` : pathname,
        replacing === pathname,
      ),
    );
  }, [pathname, search]);

  // Tiêu đề trang lấy từ h1 trong vùng nội dung, kể cả khi h1 hiện sau khi tải dữ liệu.
  useEffect(() => {
    const root = document.getElementById("portal-content");
    if (!root) return;
    let frame = 0;
    const capture = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const label = root
          .querySelector("h1")
          ?.textContent?.replace(/\s+/g, " ")
          .trim();
        const stack = read();
        const last = stack.at(-1);
        if (!label || !last || last.path !== window.location.pathname) return;
        if (last.label === label) return;
        last.label = label.slice(0, 80);
        write(stack);
      });
    };
    capture();
    const observer = new MutationObserver(capture);
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return null;
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
}

/**
 * Nút quay lại: về đúng trang trước trong phiên (giữ bộ lọc, vị trí cuộn qua
 * lịch sử trình duyệt) kèm tên trang đó; nếu mở trực tiếp thì về `fallbackHref`.
 */
export function BackButton({
  fallbackHref,
  fallbackLabel,
  className,
}: {
  fallbackHref: string;
  fallbackLabel: string;
  className?: string;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const raw = useSyncExternalStore(
    subscribe,
    () => sessionStorage.getItem(KEY),
    () => null,
  );
  const previous = useMemo(() => {
    if (!raw) return null;
    try {
      const stack = JSON.parse(raw) as Entry[];
      return stack.at(-1)?.path === pathname ? (stack.at(-2) ?? null) : null;
    } catch {
      return null;
    }
  }, [raw, pathname]);
  // Đi thẳng tới URL của trang trước (giữ bộ lọc trong URL) thay vì lùi lịch sử:
  // chuyển tab (`?tab=`) cũng tạo mục lịch sử, lùi lịch sử sẽ chỉ về tab trước.
  const href = previous?.url ?? fallbackHref;
  const label = previous ? (previous.label ?? t("navBack")) : fallbackLabel;
  return (
    <Link
      href={href}
      className={cn(
        "group mb-4 inline-flex h-8 max-w-full items-center gap-2 rounded-full border bg-card py-1 pr-3.5 pl-1 text-sm font-medium text-muted-foreground shadow-xs transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted transition-transform group-hover:-translate-x-0.5 group-hover:bg-background motion-reduce:transition-none">
        <ArrowLeft aria-hidden className="size-3.5" />
      </span>
      <span className="truncate">{t("navBackTo", { label })}</span>
    </Link>
  );
}
