"use client";

import { useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Megaphone, X } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Button } from "@qllh/ui/components/button";

export type PortalAnnouncement = {
  id: string;
  content: Record<string, string>;
};

const STORAGE_KEY = "qllh-dismissed-announcements";
const listeners = new Set<() => void>();

function readDismissed() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function dismiss(id: string) {
  const ids = new Set(readDismissed().split(",").filter(Boolean));
  ids.add(id);
  try {
    sessionStorage.setItem(STORAGE_KEY, [...ids].join(","));
  } catch {
    /* Trình duyệt chặn storage: vẫn ẩn trong lần hiển thị này. */
  }
  listeners.forEach((listener) => listener());
}

/** ADMIN-025: thông báo đang hiệu lực theo vai trò; ẩn được trong phiên này. */
export function AnnouncementBanner({
  announcements,
}: {
  announcements: PortalAnnouncement[];
}) {
  const t = useTranslations();
  const locale = useLocale();
  const dismissed = useSyncExternalStore(subscribe, readDismissed, () => "");
  const hidden = new Set(dismissed.split(",").filter(Boolean));
  const visible = announcements.filter((item) => !hidden.has(item.id));
  if (!visible.length) return null;
  return (
    <div className="mb-4 grid gap-2">
      {visible.map((item) => (
        <Alert
          key={item.id}
          className="border-sky-200 bg-sky-50 pr-12 text-sky-950 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-100"
        >
          <Megaphone />
          <AlertDescription className="text-current">
            {item.content[locale] ?? item.content.vi ?? ""}
          </AlertDescription>
          <Button
            variant="ghost"
            size="icon-xs"
            className="absolute top-2 right-2"
            aria-label={t("announcementDismiss")}
            onClick={() => dismiss(item.id)}
          >
            <X />
          </Button>
        </Alert>
      ))}
    </div>
  );
}
