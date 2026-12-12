"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  BookMarked,
  CalendarClock,
  CalendarX,
  ChevronDown,
  EyeOff,
  ListChecks,
  Paperclip,
  Search,
  Send,
} from "lucide-react";
import { PROGRAM_PUBLICATION_LIMITS as L } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Sheet, SheetContent, SheetTitle } from "@qllh/ui/components/sheet";
import { cn } from "@qllh/ui/lib/utils";
import { card } from "./plan-view";
import {
  filterLessons,
  lessonFilters,
  lessonState,
  lessonTimes,
  type LessonFilter,
  type LessonTime,
} from "./publication/lesson-state";
import type { ReleaseRequest } from "./publication/release-dialog";
import { PublicationState } from "./publication/state-label";
import type { Program, ProgramLesson } from "./types";

/** Mục "Tổng quát" dùng id rỗng (URL không có `buoi`). */
export const OVERVIEW = "";

type Query = { text: string; filter: LessonFilter; time: LessonTime };
const EMPTY_QUERY: Query = { text: "", filter: "ALL", time: "ALL" };

type ListProps = {
  program: Program;
  selected: string;
  onSelect: (id: string) => void;
  /** Các buổi đang chọn; null = không ở chế độ chọn nhiều. */
  picked: ReadonlySet<string> | null;
  onPick: (ids: ReadonlySet<string> | null) => void;
  onBulk: (request: ReleaseRequest) => void;
};

/**
 * Danh sách buổi của giáo viên: tìm, lọc, chọn nhiều. Máy tính: cột trái dính
 * đầu trang; điện thoại: một nút mở ngăn danh sách, cùng bộ lọc.
 */
export function ProgramList(props: ListProps) {
  const t = useTranslations();
  const { program, selected, onSelect } = props;
  const [query, setQuery] = useState(EMPTY_QUERY);
  const [open, setOpen] = useState(false);
  const index = program.lessons.findIndex((lesson) => lesson.id === selected);
  const body = <ListBody {...props} query={query} onQuery={setQuery} />;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={cn(
          card,
          "flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden",
        )}
      >
        <ListChecks aria-hidden className="size-4 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium">{t("m04PubOpenList")}</span>
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {index >= 0
            ? t("m04ProgramLessonPosition", {
                index: index + 1,
                total: program.lessons.length,
              })
            : t("m04PubLessonCount", { count: program.lessons.length })}
        </span>
        <ChevronDown aria-hidden className="size-4 text-muted-foreground" />
      </button>
      <nav
        aria-label={t("m04ProgramNavTitle")}
        className={cn(
          card,
          "hidden min-w-0 overflow-hidden lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6rem)] lg:flex-col lg:self-start",
        )}
      >
        {body}
      </nav>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="left"
          closeLabel={t("modalClose")}
          className="gap-0 data-[side=left]:w-full data-[side=left]:sm:max-w-sm lg:hidden"
        >
          <SheetTitle className="px-4 pt-4 pb-1">
            {t("m04ProgramNavTitle")}
          </SheetTitle>
          <ListBody
            {...props}
            inSheet
            query={query}
            onQuery={setQuery}
            onSelect={(id) => {
              setOpen(false);
              onSelect(id);
            }}
            onBulk={(request) => {
              // Đóng ngăn trước khi mở hộp xác nhận: không chồng hai lớp.
              setOpen(false);
              props.onBulk(request);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

function ListBody({
  program,
  selected,
  onSelect,
  picked,
  onPick,
  onBulk,
  query,
  onQuery,
  inSheet = false,
}: ListProps & {
  query: Query;
  onQuery: (query: Query) => void;
  inSheet?: boolean;
}) {
  const t = useTranslations();
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [now] = useState(() => Date.now());
  const shown = filterLessons(program.lessons, query, now);
  const selecting = picked !== null;
  const filtered = query.text.trim() !== "" || query.filter !== "ALL" || query.time !== "ALL"; // prettier-ignore
  // Chỉ gợi ý chọn buổi công bố được; buổi hủy/nháp không vào lựa chọn ngầm.
  const selectable = shown.filter(
    (lesson) =>
      (lesson.status === "SCHEDULED" || lesson.status === "COMPLETED") &&
      lesson.publishedAt,
  );

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>("[aria-current='true']")
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const toggle = (lessonId: string) => {
    const next = new Set(picked);
    if (!next.delete(lessonId)) next.add(lessonId);
    onPick(next);
  };

  return (
    <>
      <div className={cn("grid gap-2 border-b p-3", inSheet && "px-4")}>
        <div className="flex min-h-9 items-center justify-between gap-2">
          {inSheet ? (
            <span className="text-sm text-muted-foreground">
              {t("m04PubLessonCount", { count: program.lessons.length })}
            </span>
          ) : (
            <h2 className="text-sm font-semibold">{t("m04ProgramLessons")}</h2>
          )}
          {program.class.publishable && program.lessons.length ? (
            <Button
              variant={selecting ? "secondary" : "ghost"}
              aria-pressed={selecting}
              className="min-h-9 pointer-coarse:min-h-11"
              onClick={() => onPick(selecting ? null : new Set())}
            >
              {t(selecting ? "m04PubSelectDone" : "m04PubSelectMany")}
            </Button>
          ) : null}
        </div>
        <div className="relative">
          <label htmlFor={`${id}-search`} className="sr-only">
            {t("m04PubSearch")}
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={`${id}-search`}
            type="search"
            value={query.text}
            placeholder={t("m04PubSearch")}
            className="pl-8"
            onChange={(event) =>
              onQuery({ ...query, text: event.target.value })
            }
          />
        </div>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-2">
          <NativeSelect
            aria-label={t("m04PubFilterLabel")}
            className="w-full"
            value={query.filter}
            onChange={(event) =>
              onQuery({ ...query, filter: event.target.value as LessonFilter })
            }
          >
            {lessonFilters.map((filter) => (
              <NativeSelectOption key={filter} value={filter}>
                {t(`m04PubFilter_${filter}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <NativeSelect
            aria-label={t("m04PubTimeLabel")}
            className="w-full"
            value={query.time}
            onChange={(event) =>
              onQuery({ ...query, time: event.target.value as LessonTime })
            }
          >
            {lessonTimes.map((time) => (
              <NativeSelectOption key={time} value={time}>
                {t(`m04PubTime_${time}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>

      <ul
        ref={listRef}
        className="grid min-h-0 flex-1 content-start gap-0.5 overflow-y-auto overscroll-contain p-1.5"
      >
        {!selecting && !filtered ? (
          <li>
            <button
              type="button"
              aria-current={selected === OVERVIEW ? "true" : undefined}
              onClick={() => onSelect(OVERVIEW)}
              className={rowClass(selected === OVERVIEW)}
            >
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-md border bg-background"
              >
                <BookMarked className="size-4" />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate font-medium">
                  {t("m04ProgramOverview")}
                </span>
                <PublicationState
                  state={
                    program.syllabus.visibility === "VISIBLE" &&
                    program.syllabus.hasUnpublishedChanges
                      ? "VISIBLE_CHANGED"
                      : program.syllabus.visibility
                  }
                  timezone={program.class.timezone}
                />
              </span>
            </button>
          </li>
        ) : null}
        {shown.map((lesson) => (
          <li key={lesson.id}>
            {selecting ? (
              <label
                className={cn(
                  rowClass(picked.has(lesson.id)),
                  "cursor-pointer has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                  lesson.status === "CANCELLED" && "cursor-default",
                )}
              >
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary outline-none"
                  aria-label={t("m04PubSelectLesson", { code: lesson.code })}
                  checked={picked.has(lesson.id)}
                  disabled={
                    lesson.status === "CANCELLED" ||
                    (!picked.has(lesson.id) && picked.size >= L.batchMax)
                  }
                  onChange={() => toggle(lesson.id)}
                />
                <LessonRow lesson={lesson} />
              </label>
            ) : (
              <button
                type="button"
                aria-current={selected === lesson.id ? "true" : undefined}
                onClick={() => onSelect(lesson.id)}
                className={rowClass(selected === lesson.id)}
              >
                <LessonRow lesson={lesson} />
              </button>
            )}
          </li>
        ))}
        {filtered && !shown.length ? (
          <li className="grid justify-items-center gap-2 px-3 py-6 text-center text-sm text-muted-foreground">
            {t("m04PubNoMatch")}
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => onQuery(EMPTY_QUERY)}
            >
              {t("m04PubClearFilters")}
            </Button>
          </li>
        ) : null}
      </ul>

      {selecting ? (
        <BulkBar
          picked={picked}
          total={program.lessons.length}
          selectable={selectable}
          onPick={onPick}
          onBulk={onBulk}
        />
      ) : null}
    </>
  );
}

function LessonRow({ lesson }: { lesson: ProgramLesson }) {
  const t = useTranslations();
  const format = useFormatter();
  const date = (options: {
    weekday?: "short";
    day?: "numeric";
    month?: "numeric";
  }) =>
    format.dateTime(new Date(lesson.startsAt), {
      ...options,
      timeZone: lesson.timezone,
    });
  const title = lesson.plan?.title || lesson.title;
  const cancelled = lesson.status === "CANCELLED";
  return (
    <>
      <span
        aria-hidden
        className="grid w-10 shrink-0 justify-items-center rounded-md border bg-background py-1 leading-none"
      >
        <span className="text-[10px] text-muted-foreground uppercase">
          {date({ weekday: "short" })}
        </span>
        <span className="mt-0.5 text-xs font-semibold tabular-nums">
          {date({ day: "numeric", month: "numeric" })}
        </span>
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span
          className={cn(
            "truncate font-medium",
            cancelled && "text-muted-foreground line-through",
          )}
        >
          {title || t("m04ProgramLessonCode", { code: lesson.code })}
        </span>
        <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
          <PublicationState
            compact
            state={lessonState(lesson)}
            publication={lesson.publication}
            timezone={lesson.timezone}
          />
          {!lesson.plan && !cancelled ? (
            <span className="shrink-0">· {t("m04PubFilter_NO_PLAN")}</span>
          ) : null}
        </span>
      </span>
      {lesson.documentCount ? (
        <span className="inline-flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground tabular-nums">
          <Paperclip aria-hidden className="size-3" />
          {lesson.documentCount}
        </span>
      ) : null}
    </>
  );
}

function BulkBar({
  picked,
  total,
  selectable,
  onPick,
  onBulk,
}: {
  picked: ReadonlySet<string>;
  total: number;
  selectable: readonly ProgramLesson[];
  onPick: (ids: ReadonlySet<string>) => void;
  onBulk: (request: ReleaseRequest) => void;
}) {
  const t = useTranslations();
  const lessonIds = [...picked];
  const none = picked.size === 0;
  const all = selectable.slice(0, L.batchMax);
  return (
    <div className="grid gap-2 border-t bg-muted/30 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <span role="status" className="font-medium tabular-nums">
          {t("m04PubSelected", { count: picked.size, total })}
        </span>
        {none ? (
          <Button
            variant="link"
            className="min-h-9 px-0 pointer-coarse:min-h-11"
            disabled={!all.length}
            onClick={() => onPick(new Set(all.map((lesson) => lesson.id)))}
          >
            {t("m04PubSelectShown", { count: all.length })}
          </Button>
        ) : (
          <Button
            variant="link"
            className="min-h-9 px-0 pointer-coarse:min-h-11"
            onClick={() => onPick(new Set())}
          >
            {t("m04PubSelectNone")}
          </Button>
        )}
      </div>
      {picked.size >= L.batchMax ? (
        <p className="text-xs text-muted-foreground">
          {t("m04PubSelectMax", { max: L.batchMax })}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          className="min-h-11 flex-1"
          disabled={none}
          onClick={() =>
            onBulk({ kind: "PUBLISH", lessonIds, timing: { mode: "NOW" } })
          }
        >
          <Send aria-hidden />
          {t("m04PubPublishNow")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={none}
            aria-label={t("m04PubBulkActions")}
            render={
              <Button variant="outline" className="min-h-11 shrink-0 px-3" />
            }
          >
            <ChevronDown aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {(
              [
                ["PUBLISH", CalendarClock, "m04PubSchedule"],
                ["RESCHEDULE", CalendarClock, "m04PubReschedule"],
                ["CANCEL_PENDING", CalendarX, "m04PubCancelPending"],
              ] as const
            ).map(([kind, Icon, text]) => (
              <DropdownMenuItem
                key={text}
                className="min-h-11"
                onClick={() =>
                  onBulk({
                    kind,
                    lessonIds,
                    ...(kind === "PUBLISH"
                      ? { timing: { mode: "BEFORE_START" as const } }
                      : {}),
                  })
                }
              >
                <Icon />
                {t(text)}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="min-h-11"
              onClick={() => onBulk({ kind: "HIDE", lessonIds })}
            >
              <EyeOff />
              {t("m04PubHide")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** Một dòng danh sách, dùng chung cho cả hai cổng. */
export function rowClass(active: boolean) {
  return cn(
    "flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
    active ? "bg-primary/10" : "hover:bg-muted",
  );
}
