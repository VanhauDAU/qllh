"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@qllh/ui/lib/utils";
import { zonedDayKey } from "../shared/home-parts";

const DAY = 86_400_000;
const RANGES = ["7", "30", "90", "month"] as const;
type Range = (typeof RANGES)[number];
type Series = "joins" | "applications";

/**
 * Biểu đồ cột theo ngày: số học viên vào lớp (ghi danh) hoặc số đơn đăng ký
 * mới. Một loạt, một màu chủ đạo; rê chuột/chạm vào cột để xem số của ngày.
 * Dữ liệu chỉ là mốc thời gian (90 ngày gần nhất) do máy chủ trả về.
 */
export function EnrolmentChart({
  joins,
  applications,
  now,
  timeZone,
}: {
  joins: string[];
  applications: string[];
  now: string;
  timeZone: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [range, setRange] = useState<Range>("30");
  const [series, setSeries] = useState<Series>("joins");
  const [active, setActive] = useState<number | null>(null);

  const totals = useMemo(() => {
    const count = (rows: string[]) => {
      const map = new Map<string, number>();
      for (const row of rows) {
        const key = zonedDayKey(new Date(row), timeZone);
        map.set(key, (map.get(key) ?? 0) + 1);
      }
      return map;
    };
    return { joins: count(joins), applications: count(applications) };
  }, [joins, applications, timeZone]);

  const days = useMemo(() => {
    const end = new Date(now);
    const todayKey = zonedDayKey(end, timeZone);
    const length =
      range === "month" ? Number(todayKey.slice(8, 10)) : Number(range);
    return Array.from({ length }, (_, index) => {
      const date = new Date(end.getTime() - (length - 1 - index) * DAY);
      const key = zonedDayKey(date, timeZone);
      return {
        key,
        date,
        joins: totals.joins.get(key) ?? 0,
        applications: totals.applications.get(key) ?? 0,
      };
    });
  }, [now, range, timeZone, totals]);

  const values = days.map((day) => day[series]);
  const peak = Math.max(...values, 0);
  const top = Math.max(4, Math.ceil(peak / 4) * 4);
  const ticks = [0, 1, 2, 3, 4].map((step) => (top / 4) * step);
  const sum = (key: Series) => days.reduce((total, day) => total + day[key], 0);
  const short = new Intl.DateTimeFormat(locale, {
    timeZone,
    day: "numeric",
    month: "numeric",
  });
  const long = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "numeric",
  });
  const labelEvery = days.length <= 10 ? 1 : days.length <= 31 ? 5 : 15;
  const seriesLabel = (key: Series, count: number) =>
    key === "joins"
      ? t("teacherHomeTrendJoinsCount", { count })
      : t("teacherHomeTrendApplicationsCount", { count });
  const focus = active === null ? null : days[active];

  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t("teacherHomeTrendRange")}
          value={range}
          onChange={(value) => {
            setRange(value);
            setActive(null);
          }}
          options={RANGES.map((value) => ({
            value,
            label:
              value === "month"
                ? t("teacherHomeTrendMonth")
                : t("teacherHomeTrendDays", { count: Number(value) }),
          }))}
        />
        <Segmented
          label={t("teacherHomeTrendSeries")}
          value={series}
          onChange={setSeries}
          options={[
            { value: "joins", label: t("teacherHomeTrendJoins") },
            { value: "applications", label: t("teacherHomeTrendApplications") },
          ]}
        />
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {focus ? (
          <>
            <span className="font-medium text-foreground first-letter:uppercase">
              {long.format(focus.date)}
            </span>
            {" · "}
            {seriesLabel(series, focus[series])}
          </>
        ) : (
          <>
            <span className="font-medium text-foreground">
              {seriesLabel("joins", sum("joins"))}
            </span>
            {" · "}
            {seriesLabel("applications", sum("applications"))}
          </>
        )}
      </p>

      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div
          aria-hidden
          className="relative h-44 text-right text-[11px] text-muted-foreground tabular-nums"
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 translate-y-1/2 leading-none"
              style={{ bottom: `${(tick / top) * 100}%` }}
            >
              {tick}
            </span>
          ))}
          <span className="invisible">{top}</span>
        </div>
        <div className="relative h-44">
          {ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className={cn(
                "absolute inset-x-0 border-t",
                tick === 0 ? "border-border" : "border-border/50 border-dashed",
              )}
              style={{ bottom: `${(tick / top) * 100}%` }}
            />
          ))}
          <ol
            className="absolute inset-0 flex items-end gap-[2px]"
            onMouseLeave={() => setActive(null)}
          >
            {days.map((day, index) => {
              const value = day[series];
              return (
                <li
                  key={day.key}
                  className="flex h-full min-w-0 flex-1 items-end"
                >
                  <button
                    type="button"
                    aria-label={`${long.format(day.date)}: ${seriesLabel(series, value)}`}
                    onMouseEnter={() => setActive(index)}
                    onFocus={() => setActive(index)}
                    onBlur={() => setActive(null)}
                    onClick={() => setActive(index)}
                    className="group flex h-full w-full items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <span
                      className={cn(
                        "block w-full max-w-6 rounded-t-[4px] transition-colors",
                        value
                          ? active === index
                            ? "bg-primary"
                            : "bg-primary/80 group-hover:bg-primary"
                          : "h-0",
                        active === index &&
                          !value &&
                          "h-0.5 bg-muted-foreground/40",
                      )}
                      style={
                        value
                          ? { height: `max(3px, ${(value / top) * 100}%)` }
                          : undefined
                      }
                    />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        <div
          aria-hidden
          className="flex gap-[2px] pt-1.5 text-[11px] text-muted-foreground tabular-nums"
        >
          {days.map((day, index) => (
            <span key={day.key} className="relative min-w-0 flex-1">
              {(days.length - 1 - index) % labelEvery === 0 ? (
                <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">
                  {short.format(day.date)}
                </span>
              ) : null}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex rounded-lg border bg-muted/40 p-0.5"
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-md px-2.5 py-1 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              selected
                ? "bg-background font-medium text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
