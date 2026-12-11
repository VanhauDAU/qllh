"use client";
import Link from "next/link";
import { ArrowRight, MessageSquareHeart } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { buttonVariants } from "@qllh/ui/components/button";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { feedbackHref } from "./links";
import type { FeedbackInbox } from "./types";

/** Cửa sổ "chờ nhận xét" — khớp `AWAITING_FEEDBACK_DAYS` ở service. */
const AWAITING_DAYS = 14;

/**
 * Trang "Cần nhận xét": buổi đã kết thúc gần đây còn học viên có mặt chưa có
 * nhận xét. Mỗi dòng mở thẳng tab Nhận xét của đúng buổi (luồng chuẩn).
 */
export function FeedbackInboxScreen() {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const inbox = useApiQuery<FeedbackInbox>("/api/m04/feedback/inbox");
  useLiveRefresh(["attendance", "schedule"], inbox.refetch);
  const data = inbox.data ?? null;
  return (
    <div className="mx-auto w-full max-w-4xl">
      <PageHeader
        title={t("m04FbInboxTitle")}
        description={t("m04FbInboxDescription", { days: AWAITING_DAYS })}
      />
      {!data && inbox.error ? (
        <MascotNotice
          variant="error"
          title={t("m04FbInboxError")}
          description={errorText(inbox.error.code)}
          action={
            <Button onClick={() => void inbox.refetch()}>
              {t("m04FbRetry")}
            </Button>
          }
        />
      ) : !data ? (
        <MascotLoader active layout="page" />
      ) : !data.items.length ? (
        <EmptyState
          mascot="empty"
          title={t("m04FbInboxEmpty")}
          description={t("m04FbInboxEmptyHint")}
        />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-xs">
          {data.items.map((item) => (
            <li key={item.lessonId}>
              <Link
                href={feedbackHref(item.classId, item.lessonId)}
                className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <MessageSquareHeart aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {item.className}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {item.lessonCode}
                    {item.lessonTitle ? ` · ${item.lessonTitle}` : ""} ·{" "}
                    {format.dateTime(new Date(item.startsAt), {
                      weekday: "short",
                      day: "numeric",
                      month: "numeric",
                      timeZone: item.timezone,
                    })}
                  </span>
                  <span className="mt-1 inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                    <span
                      aria-hidden
                      className="size-1.5 rounded-full bg-amber-500"
                    />
                    {t("m04FbInboxMissing", { count: item.missing })}
                  </span>
                </span>
                <span
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "hidden shrink-0 sm:inline-flex",
                  )}
                >
                  {t("m04FbInboxOpen")}
                  <ArrowRight aria-hidden />
                </span>
                <ArrowRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground sm:hidden"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
