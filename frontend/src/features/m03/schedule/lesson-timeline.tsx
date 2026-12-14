"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, MapPin, Video } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import {
  LessonKindBadge,
  LessonStatusBadge,
  localDateKey,
  useLessonTime,
  type LessonKind,
  type LessonStatus,
} from "./schedule-parts";

export type TimelineFilter = "upcoming" | "past" | "all";

/** Một buổi trên dòng thời gian; mỗi cổng tự dựng từ dữ liệu của mình. */
export type TimelineRow = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  timezone: string;
  mode: "ONLINE" | "IN_PERSON";
  /** Nơi học đã dịch sẵn (trực tuyến / địa điểm / chưa có link). */
  place: string;
  status: LessonStatus;
  kind: LessonKind;
  /** Lý do hủy hoặc ghi chú ngắn, hiện sau nơi học. */
  note?: string | null;
  /** Nhãn phụ (ngày nghỉ, trùng lịch…). */
  badges?: React.ReactNode;
  /** Nút bên phải (vào lớp, menu thao tác). */
  action?: React.ReactNode;
  /** Có: bấm ngày + nội dung buổi để mở chi tiết buổi. */
  href?: string;
  /**
   * Chế độ chọn nhiều: có giá trị → hiện ô chọn, bấm dòng để chọn/bỏ chọn;
   * `null` → dòng không chọn được (làm mờ, giữ thẳng hàng). Bỏ trống khi
   * không ở chế độ chọn.
   */
  select?: { checked: boolean; onToggle: () => void } | null;
};

const PAGE = 10;

/** Buổi đã qua: hết giờ và không còn là nháp. */
export function isPastLesson(
  row: { endsAt: string; status: LessonStatus },
  now: number,
) {
  return row.status !== "DRAFT" && new Date(row.endsAt).getTime() <= now;
}

/** Lọc theo Sắp tới/Đã qua/Tất cả; "Đã qua" xếp mới nhất trước. */
export function filterLessons<
  T extends { endsAt: string; status: LessonStatus },
>(rows: T[], filter: TimelineFilter, now: number) {
  if (filter === "all") return rows;
  if (filter === "upcoming")
    return rows.filter((row) => !isPastLesson(row, now));
  return rows.filter((row) => isPastLesson(row, now)).reverse();
}

/** Bộ lọc dạng nút gạt, mỗi lựa chọn kèm số buổi. */
export function TimelineFilterBar<T extends TimelineFilter | "hidden">({
  value,
  onChange,
  counts,
}: {
  value: T;
  onChange: (value: T) => void;
  counts: Partial<Record<T, number>>;
}) {
  const t = useTranslations();
  const label = {
    upcoming: t("m03ScheduleFilterUpcoming"),
    past: t("m03ScheduleFilterPast"),
    all: t("m03ScheduleFilterAll"),
    hidden: t("m03ScheduleFilterHidden"),
  };
  return (
    <div
      role="tablist"
      aria-label={t("m03ScheduleFilter")}
      className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg bg-muted p-1"
    >
      {(Object.keys(counts) as T[]).map((item) => (
        <button
          key={item}
          type="button"
          role="tab"
          aria-selected={value === item}
          onClick={() => onChange(item)}
          className={cn(
            "inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            value === item
              ? "bg-background font-medium text-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label[item]}
          <span
            className={cn(
              "rounded-full px-1.5 text-xs tabular-nums",
              value === item
                ? "bg-primary/10 text-primary"
                : "bg-background/70 text-muted-foreground",
            )}
          >
            {counts[item]}
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Danh sách buổi học dạng dòng thời gian, dùng chung cho tab Lịch học của
 * giáo viên và học viên: nhóm theo tháng, mỗi buổi một dòng gọn có ô ngày,
 * nổi bật buổi đang diễn ra/tiếp theo, buổi đã qua làm mờ; hiện dần theo trang
 * để danh sách dài không rối.
 */
export function LessonTimeline({
  rows,
  now,
  empty,
}: {
  rows: TimelineRow[];
  now: number;
  empty: React.ReactNode;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const time = useLessonTime();
  const [shown, setShown] = useState(PAGE);

  const nextId = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            row.status === "SCHEDULED" && new Date(row.endsAt).getTime() > now,
        )
        .sort(
          (a, b) =>
            new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
        )[0]?.id,
    [rows, now],
  );

  const months = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: TimelineRow[] }> =
      [];
    for (const row of rows.slice(0, shown)) {
      const key = localDateKey(row.startsAt, row.timezone).slice(0, 7);
      const last = groups[groups.length - 1];
      if (last?.key === key) last.items.push(row);
      else
        groups.push({
          key,
          label: new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric",
            timeZone: row.timezone,
          }).format(new Date(row.startsAt)),
          items: [row],
        });
    }
    return groups;
  }, [rows, shown, locale]);

  if (rows.length === 0) return <div className="p-4">{empty}</div>;
  const todayKey = (timeZone: string) =>
    localDateKey(new Date(now).toISOString(), timeZone);
  const rest = rows.length - shown;

  return (
    <div>
      {months.map((month) => (
        <section key={month.key}>
          <h3 className="border-y bg-muted/40 px-4 py-1.5 text-xs font-semibold text-muted-foreground first-letter:uppercase first:border-t-0">
            {month.label}
          </h3>
          <ol className="divide-y">
            {month.items.map((row) => {
              const start = new Date(row.startsAt).getTime();
              const end = new Date(row.endsAt).getTime();
              const cancelled = row.status === "CANCELLED";
              const past = isPastLesson(row, now);
              const live =
                row.status === "SCHEDULED" && now >= start && now < end;
              const next = !live && row.id === nextId;
              const today =
                localDateKey(row.startsAt, row.timezone) ===
                todayKey(row.timezone);
              const Icon = row.mode === "ONLINE" ? Video : MapPin;
              const selecting = row.select !== undefined;
              const checked = row.select?.checked ?? false;
              return (
                <li
                  key={row.id}
                  className={cn(
                    "flex items-center gap-3 px-4 py-2.5 transition-colors",
                    !selecting && live && "bg-primary/5",
                    !selecting && next && "bg-accent/40",
                    checked && "bg-primary/8",
                    row.select === null && "opacity-45",
                  )}
                >
                  {selecting ? (
                    <input
                      type="checkbox"
                      disabled={!row.select}
                      checked={checked}
                      onChange={row.select?.onToggle}
                      aria-label={t("m03ScheduleSelectLesson", {
                        code: row.code,
                      })}
                      className="size-4 shrink-0 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-0"
                    />
                  ) : null}
                  <OpenArea
                    href={selecting ? undefined : row.href}
                    onOpen={row.select?.onToggle}
                    toggles={!!row.select}
                  >
                    <div
                      className={cn(
                        "grid w-12 shrink-0 justify-items-center rounded-lg border py-1 leading-none",
                        today
                          ? "border-primary bg-primary text-primary-foreground"
                          : "bg-background",
                        (past || cancelled) && !today && "opacity-60",
                      )}
                    >
                      <span
                        className={cn(
                          "text-[10px] font-medium uppercase",
                          !today && "text-muted-foreground",
                        )}
                      >
                        {time.weekdayShort(row.startsAt, row.timezone)}
                      </span>
                      <span className="mt-0.5 text-lg font-semibold tabular-nums">
                        {time.dayOfMonth(row.startsAt, row.timezone)}
                      </span>
                    </div>
                    <div
                      className={cn(
                        "min-w-0 flex-1",
                        (past || cancelled) && "text-muted-foreground",
                      )}
                    >
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                          className={cn(
                            "text-sm font-semibold tabular-nums",
                            cancelled && "line-through",
                          )}
                        >
                          {time.time(row.startsAt, row.timezone)}–
                          {time.time(row.endsAt, row.timezone)}
                        </span>
                        {live ? (
                          <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                            {t("m03LessonOngoing")}
                          </span>
                        ) : next ? (
                          <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                            {t("m03ScheduleNextLesson")}
                          </span>
                        ) : null}
                        <LessonKindBadge kind={row.kind} />
                        {row.badges}
                      </p>
                      <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                        <span className="truncate">
                          {row.title ? (
                            <span
                              className={cn(
                                "font-medium",
                                !past && !cancelled && "text-foreground",
                              )}
                            >
                              {row.title} ·{" "}
                            </span>
                          ) : null}
                          <span className="font-mono">{row.code}</span>
                        </span>
                        <span aria-hidden>·</span>
                        <Icon aria-hidden className="size-3.5 shrink-0" />
                        <span className="truncate">
                          {row.place}
                          {row.note ? ` · ${row.note}` : null}
                        </span>
                      </p>
                    </div>
                  </OpenArea>
                  {row.status !== "SCHEDULED" ? (
                    <span className="shrink-0">
                      <LessonStatusBadge status={row.status} />
                    </span>
                  ) : null}
                  {row.action}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {rest > 0 ? (
        <div className="border-t p-2">
          <Button
            variant="ghost"
            className="w-full text-muted-foreground"
            onClick={() => setShown((value) => value + PAGE)}
          >
            <ChevronDown aria-hidden />
            {t("lessonTimelineShowMore", { count: Math.min(rest, PAGE) })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Vùng ngày + nội dung của một buổi: là liên kết khi có `href`,
 * nếu không chỉ là khung bố cục. Nút thao tác bên phải nằm ngoài vùng này.
 */
function OpenArea({
  href,
  onOpen,
  toggles,
  children,
}: {
  href?: string;
  onOpen?: () => void;
  /** Chế độ chọn: bấm vùng này bật/tắt ô chọn; bàn phím dùng ô chọn. */
  toggles?: boolean;
  children: React.ReactNode;
}) {
  const linkClass =
    "-mx-2 -my-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50";
  if (href)
    return (
      <Link href={href} prefetch={false} className={linkClass}>
        {children}
      </Link>
    );
  if (!onOpen)
    return (
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
    );
  return (
    <button
      type="button"
      onClick={onOpen}
      tabIndex={toggles ? -1 : undefined}
      className={linkClass}
    >
      {children}
    </button>
  );
}
