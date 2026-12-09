"use client";

import { useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@qllh/ui/components/tooltip";
import { cn } from "@qllh/ui/lib/utils";

const intlLocale: Record<string, string> = {
  vi: "vi-VN",
  en: "en",
  "zh-CN": "zh-CN",
};

function subscribe(onTick: () => void) {
  const id = window.setInterval(onTick, 1000);
  return () => window.clearInterval(id);
}
/** Chỉ đổi giá trị mỗi phút nên component chỉ render lại mỗi phút. */
const currentMinute = () => Math.floor(Date.now() / 60_000);
const serverMinute = () => null;

/** Ngày giờ hiện tại theo múi giờ tài khoản (LOCALE-005/006: 24h). */
export function HeaderClock({
  timezone,
  className,
}: {
  timezone: string;
  className?: string;
}) {
  const t = useTranslations();
  const locale = intlLocale[useLocale()] ?? "vi-VN";
  const minute = useSyncExternalStore(subscribe, currentMinute, serverMinute);

  if (minute === null)
    return (
      <span
        aria-hidden
        className={cn("h-5 w-40 animate-pulse rounded-md bg-muted", className)}
      />
    );

  const now = new Date(minute * 60_000);
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: timezone,
  }).format(now);
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).format(now);
  const offset =
    new Intl.DateTimeFormat("en", {
      timeZone: timezone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value ?? "";

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <time
            dateTime={now.toISOString()}
            className={cn(
              "items-center gap-1.5 rounded-md px-2 text-sm text-muted-foreground tabular-nums",
              className,
            )}
          />
        }
      >
        <Clock className="size-4" aria-hidden />
        <span>{date}</span>
        <span className="font-medium text-foreground">{time}</span>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        {t("shellTimezone")}: {timezone} ({offset})
      </TooltipContent>
    </Tooltip>
  );
}
