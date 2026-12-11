"use client";

import { createContext, useContext, useState } from "react";
import { useTranslations } from "next-intl";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { LIBRARY_LAYOUT_COOKIE, type LibraryLayout } from "./paths";

const LayoutContext = createContext<{
  layout: LibraryLayout;
  setLayout: (layout: LibraryLayout) => void;
} | null>(null);

/**
 * Giữ chế độ xem Thẻ/Danh sách của Kho tài liệu. Đổi là áp dụng ngay (không
 * tải lại trang) và lưu vào cookie một năm, dùng chung máy tính và điện thoại.
 */
export function LibraryLayoutProvider({
  initial,
  children,
}: {
  initial: LibraryLayout;
  children: React.ReactNode;
}) {
  const [layout, setState] = useState(initial);
  const setLayout = (next: LibraryLayout) => {
    setState(next);
    document.cookie = `${LIBRARY_LAYOUT_COOKIE}=${next};path=/;max-age=31536000;samesite=lax`;
  };
  return (
    <LayoutContext.Provider value={{ layout, setLayout }}>
      {children}
    </LayoutContext.Provider>
  );
}

export function useLibraryLayout() {
  return useContext(LayoutContext)?.layout ?? "list";
}

/** Nút chuyển hai chế độ xem, kiểu nút đôi của Google Drive. */
export function LayoutToggle() {
  const t = useTranslations();
  const context = useContext(LayoutContext);
  if (!context) return null;
  const options = [
    { value: "list", label: t("m04LibraryLayoutList"), icon: List },
    { value: "grid", label: t("m04LibraryLayoutGrid"), icon: LayoutGrid },
  ] as const;
  return (
    <div
      role="group"
      aria-label={t("m04LibraryLayout")}
      className="inline-flex shrink-0 rounded-full border bg-background p-0.5"
    >
      {options.map(({ value, label, icon: Icon }) => {
        const active = context.layout === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            title={label}
            onClick={() => context.setLayout(value)}
            className={cn(
              "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-primary/10 font-medium text-foreground dark:bg-primary/20"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon aria-hidden className="size-4" />
            <span className="sr-only sm:not-sr-only">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
