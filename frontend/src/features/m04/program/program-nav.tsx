"use client";
import { useEffect, useId, useRef } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { BookMarked, Check, Paperclip } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";

export type ProgramNavItem = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
  timezone: string;
  /** Đã có giáo án. */
  filled: boolean;
  cancelled?: boolean;
  draft?: boolean;
  documentCount?: number;
};

/** Mục "Tổng quát" dùng id rỗng (URL không có `buoi`). */
export const OVERVIEW = "";

/**
 * Cột trái của tab Chương trình: "Tổng quát" rồi các buổi theo thứ tự thời
 * gian. Màn hẹp: chip cuộn ngang một hàng; từ `lg`: danh sách dọc, dính đầu
 * trang. Chấm xanh = buổi đã có giáo án.
 */
export function ProgramNav({
  items,
  selected,
  onSelect,
  overviewHint,
}: {
  items: readonly ProgramNavItem[];
  selected: string;
  onSelect: (id: string) => void;
  overviewHint?: string;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const headingId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const filled = items.filter((item) => item.filled && !item.cancelled).length;
  const live = items.filter((item) => !item.cancelled).length;

  // Đưa mục đang chọn vào tầm nhìn (chip trên điện thoại, danh sách dài trên máy tính).
  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(
      "[aria-current='true']",
    );
    node?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);

  const date = (
    item: ProgramNavItem,
    options: { weekday?: "short"; day?: "numeric"; month?: "numeric" },
  ) =>
    format.dateTime(new Date(item.startsAt), {
      ...options,
      timeZone: item.timezone,
    });

  return (
    <nav
      aria-labelledby={headingId}
      className="min-w-0 lg:sticky lg:top-20 lg:self-start"
    >
      <div className="lg:rounded-xl lg:border lg:bg-card lg:shadow-xs">
        <div className="hidden items-center justify-between gap-2 border-b px-3 py-2.5 lg:flex">
          <h2 id={headingId} className="text-sm font-semibold">
            {t("m04ProgramNavTitle")}
          </h2>
          {live ? (
            <span className="text-xs text-muted-foreground tabular-nums">
              {t("m04ProgramNavFilled", { filled, total: live })}
            </span>
          ) : null}
        </div>
        <ul
          ref={listRef}
          className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:max-h-[calc(100dvh-10rem)] lg:flex-col lg:gap-0.5 lg:overflow-x-hidden lg:overflow-y-auto lg:p-1.5"
        >
          <li className="shrink-0 lg:shrink">
            <button
              type="button"
              aria-current={selected === OVERVIEW ? "true" : undefined}
              onClick={() => onSelect(OVERVIEW)}
              className={itemClass(selected === OVERVIEW)}
            >
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-md border bg-background max-lg:size-6 max-lg:border-0 max-lg:bg-transparent"
              >
                <BookMarked className="size-4" />
              </span>
              <span className="grid min-w-0 flex-1">
                <span className="truncate font-medium">
                  {t("m04ProgramOverview")}
                </span>
                {overviewHint ? (
                  <span className="hidden truncate text-xs text-muted-foreground lg:block">
                    {overviewHint}
                  </span>
                ) : null}
              </span>
            </button>
          </li>
          {items.length ? (
            <li
              aria-hidden
              className="hidden px-2.5 pt-3 pb-1 text-xs font-medium text-muted-foreground lg:block"
            >
              {t("m04ProgramLessons")}
            </li>
          ) : null}
          {items.map((item) => {
            const active = selected === item.id;
            const name =
              item.title || t("m04ProgramLessonCode", { code: item.code });
            return (
              <li key={item.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(item.id)}
                  className={cn(
                    itemClass(active),
                    item.cancelled && "opacity-60",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid w-9 shrink-0 justify-items-center rounded-md border bg-background py-0.5 leading-none",
                      "max-lg:w-auto max-lg:border-0 max-lg:bg-transparent max-lg:py-0",
                    )}
                  >
                    <span className="text-[9px] font-medium text-muted-foreground uppercase max-lg:hidden">
                      {date(item, { weekday: "short" })}
                    </span>
                    <span className="text-sm font-semibold tabular-nums max-lg:text-xs max-lg:font-medium max-lg:text-muted-foreground">
                      <span className="lg:hidden">
                        {date(item, { day: "numeric", month: "numeric" })}
                      </span>
                      <span className="max-lg:hidden">
                        {date(item, { day: "numeric" })}
                      </span>
                    </span>
                  </span>
                  <span className="grid min-w-0 flex-1">
                    <span
                      className={cn(
                        "max-w-44 truncate lg:max-w-none",
                        item.cancelled && "line-through",
                      )}
                    >
                      {name}
                    </span>
                    <span className="hidden truncate text-xs text-muted-foreground lg:block">
                      {[
                        item.title ? item.code : null,
                        date(item, { day: "numeric", month: "numeric" }),
                        item.cancelled
                          ? t("m04ProgramCancelled")
                          : item.draft
                            ? t("m04ProgramDraftLesson")
                            : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {item.documentCount ? (
                    <span className="hidden shrink-0 items-center gap-0.5 text-xs text-muted-foreground tabular-nums lg:inline-flex">
                      <Paperclip aria-hidden className="size-3" />
                      {item.documentCount}
                    </span>
                  ) : null}
                  {item.filled ? (
                    <span
                      aria-hidden
                      className="grid size-4 shrink-0 place-items-center rounded-full bg-emerald-500 text-white"
                    >
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <span
                      aria-hidden
                      className="size-4 shrink-0 rounded-full border-2 border-dashed border-muted-foreground/40"
                    />
                  )}
                  <span className="sr-only">
                    {item.filled
                      ? t("m04ProgramPlanFilled")
                      : t("m04ProgramPlanEmpty")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

/** Chip bo tròn trên màn hẹp, dòng danh sách từ `lg`. `relative`: chứa phần sr-only khi cuộn ngang. */
function itemClass(active: boolean) {
  return cn(
    "relative flex min-h-11 w-full items-center gap-2 rounded-full border px-3 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    "lg:min-h-12 lg:rounded-lg lg:border-transparent lg:px-2",
    active
      ? "border-primary/30 bg-primary/10 font-medium text-foreground"
      : "bg-card hover:bg-muted lg:bg-transparent",
  );
}
