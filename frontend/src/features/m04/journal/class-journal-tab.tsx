"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import {
  ChevronDown,
  ClipboardList,
  Copy,
  LayoutTemplate,
  MoreHorizontal,
  PenLine,
  Search,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { MascotLoader } from "@/features/mascot";
import { useJournalDate, useJournalScheduleTime, useJournalText } from "./text";

export type ClassJournalTabProps = { classId: string; readOnly: boolean };
type Row = {
  id: string;
  code: string;
  startsAt: string;
  timezone: string;
  status: string;
  classroom: { id: string; name: string; code: string };
  journal: null | {
    id: string;
    code: string;
    status: string;
    scheduledPublishAt: string | null;
    draftRevision: { title: string } | null;
    publishedRevision: { title: string } | null;
    privateNote: { objectiveStatus: string } | null;
  };
};

const STATES = [
  "ALL",
  "NONE",
  "DRAFT",
  "SCHEDULED",
  "PUBLISHED",
  "UNPUBLISHED",
] as const;
const STATE_LABEL = {
  ALL: "all",
  NONE: "absent",
  DRAFT: "draft",
  SCHEDULED: "scheduled",
  PUBLISHED: "published",
  UNPUBLISHED: "unpublished",
} as const;

function stateOf(row: Row) {
  return row.journal?.scheduledPublishAt
    ? "SCHEDULED"
    : (row.journal?.status ?? "NONE");
}

/** Một buổi trong danh sách nhật ký: ô ngày, tiêu đề, trạng thái, thao tác. */
function JournalRow({
  row,
  state,
  label,
  dateText,
  showClass,
  canWrite,
  creating,
  onOpen,
  onWrite,
  onChoice,
}: {
  row: Row;
  state: string;
  label: string;
  dateText: string;
  showClass: boolean;
  canWrite: boolean;
  creating: boolean;
  onOpen: () => void;
  onWrite: () => void;
  onChoice: (mode: "template" | "copy") => void;
}) {
  const t = useJournalText();
  const locale = useLocale();
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, {
      timeZone: row.timezone,
      ...options,
    }).format(new Date(row.startsAt));
  const title =
    row.journal?.publishedRevision?.title || row.journal?.draftRevision?.title;
  const cancelled = row.status === "CANCELLED";
  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/30 sm:flex-nowrap",
        cancelled && "opacity-60",
      )}
    >
      <span className="grid w-14 shrink-0 justify-items-center rounded-lg border bg-background py-1 leading-none whitespace-nowrap">
        <span className="text-[10px] font-medium text-muted-foreground uppercase">
          {part({ month: "short" })}
        </span>
        <span className="mt-0.5 text-lg font-semibold tabular-nums">
          {part({ day: "numeric" })}
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p
          className={cn(
            "truncate font-medium",
            !title && "text-muted-foreground",
          )}
        >
          {title || t("noJournal")}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <span className="font-mono">{row.code}</span>
          {showClass ? ` · ${row.classroom.name}` : ""} · {dateText}
        </p>
      </div>
      <StatusBadge status={state} label={label} className="shrink-0" />
      <div className="flex w-full shrink-0 justify-end gap-2 sm:w-auto">
        {row.journal ? (
          <Button
            variant="outline"
            className="min-h-11 sm:min-h-9"
            onClick={onOpen}
          >
            {t("open")}
          </Button>
        ) : canWrite ? (
          <>
            <Button
              className="min-h-11 sm:min-h-9"
              disabled={creating}
              onClick={onWrite}
            >
              <PenLine aria-hidden />
              {t("write")}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-11 sm:size-9"
                    aria-label={t("more")}
                  />
                }
              >
                <MoreHorizontal aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => onChoice("template")}>
                  <LayoutTemplate aria-hidden />
                  {t("fromTemplate")}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onChoice("copy")}>
                  <Copy aria-hidden />
                  {t("copyFrom")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null}
      </div>
    </li>
  );
}

export function JournalList({
  classId,
  readOnly = false,
  heading = false,
}: {
  classId?: string;
  readOnly?: boolean;
  heading?: boolean;
}) {
  const t = useJournalText();
  const date = useJournalDate();
  const scheduleTime = useJournalScheduleTime();
  const errorText = useErrorText();
  const idem = useIdempotencyKey();
  const router = useRouter();
  const lessonId = useSearchParams().get("lessonId");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("ALL");
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [choice, setChoice] = useState<{
    lessonId: string;
    mode: "template" | "copy";
  } | null>(null);
  const templates = useApiQuery<Array<{ id: string; name: string }>>(
    choice?.mode === "template" ? "/api/m04/journal-templates" : null,
  );
  const params = new URLSearchParams();
  if (classId) params.set("classId", classId);
  if (heading && lessonId) params.set("lessonId", lessonId);
  const query = useApiQuery<Row[]>(`/api/m04/journals?${params}`);
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["journal"], () => query.refetch());
  const rows = query.data ?? [];
  const matches = rows.filter((row) =>
    `${row.code} ${row.classroom.name} ${row.journal?.draftRevision?.title ?? ""} ${row.journal?.publishedRevision?.title ?? ""}`
      .toLocaleLowerCase()
      .includes(q.toLocaleLowerCase()),
  );
  const filtered = matches.filter(
    (row) => status === "ALL" || status === stateOf(row),
  );
  const now = Date.now();
  // Buổi đã diễn ra: mới nhất lên trên; buổi chưa tới gom riêng, gần nhất trước.
  const started = filtered
    .filter((row) => new Date(row.startsAt).getTime() <= now)
    .sort(
      (a, b) => new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime(),
    );
  const upcoming = filtered
    .filter((row) => new Date(row.startsAt).getTime() > now)
    .sort(
      (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime(),
    );
  const todos = rows.filter(
    (row) =>
      new Date(row.startsAt).getTime() <= now &&
      (!row.journal ||
        (row.journal.status === "DRAFT" && !row.journal.scheduledPublishAt)),
  ).length;
  const statusCount = (value: string) =>
    value === "ALL"
      ? matches.length
      : matches.filter((row) => stateOf(row) === value).length;
  const label = (row: Row) => {
    const state = stateOf(row);
    return state === "NONE"
      ? t("absent")
      : state === "DRAFT"
        ? t("draft")
        : state === "SCHEDULED"
          ? t("scheduledAt").replace(
              "{time}",
              scheduleTime(row.journal!.scheduledPublishAt!, row.timezone),
            )
          : state === "PUBLISHED"
            ? t("published")
            : t("unpublished");
  };
  const renderRow = (row: Row) => (
    <JournalRow
      key={row.id}
      row={row}
      state={stateOf(row)}
      label={label(row)}
      dateText={date(row.startsAt, false, row.timezone)}
      showClass={!classId}
      canWrite={!readOnly && row.status !== "CANCELLED"}
      creating={creatingId === row.id}
      onOpen={() => router.push(`/giaovien/nhat-ky/${row.journal!.id}`)}
      onWrite={() => void create(row.id)}
      onChoice={(mode) => setChoice({ lessonId: row.id, mode })}
    />
  );

  async function create(lessonId: string) {
    setCreatingId(lessonId);
    const result = await apiRequest<{ id: string }>(
      `/api/m04/lessons/${lessonId}/journal`,
      { method: "POST", body: {}, idempotencyKey: idem.keyFor({ lessonId }) },
    );
    setCreatingId(null);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    router.push(`/giaovien/nhat-ky/${result.data.id}`);
  }

  if (query.isPending) return <MascotLoader active />;
  if (query.isError)
    return (
      <EmptyState
        title={t("error")}
        description={
          <Button variant="outline" onClick={() => void query.refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  return (
    <div className="min-w-0 space-y-5">
      {heading && (
        <PageHeader
          title={t("title")}
          description={t("subtitle")}
          className="sr-only sm:not-sr-only"
        />
      )}
      {heading && (
        <div className="flex items-center gap-4 rounded-2xl border bg-linear-to-br from-primary/10 via-primary/5 to-transparent p-4 shadow-xs">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-xs">
            <ClipboardList aria-hidden className="size-6" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">
              {t("work")}
            </p>
            <p className="text-2xl font-semibold tabular-nums">{todos}</p>
            <p className="text-xs text-muted-foreground">
              {t("noJournal")} · {t("draft")}
            </p>
          </div>
        </div>
      )}
      <DataPanel title={heading ? undefined : t("title")}>
        <div className="grid gap-3 border-b p-3">
          <label className="relative block">
            <span className="sr-only">{t("search")}</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={t("search")}
              className="min-h-11 pl-9"
            />
          </label>
          <div
            role="radiogroup"
            aria-label={t("state")}
            className="flex gap-1.5 overflow-x-auto pb-0.5"
          >
            {STATES.map((value) => {
              const selected = status === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setStatus(value)}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "bg-background text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(STATE_LABEL[value])}
                  <span
                    className={cn(
                      "rounded-full px-1.5 text-xs tabular-nums",
                      selected
                        ? "bg-primary-foreground/20"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {statusCount(value)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        {!filtered.length ? (
          <EmptyState
            title={rows.length ? t("noResults") : t("empty")}
            description={rows.length ? undefined : t("emptyHint")}
            mascot={rows.length ? "thinking" : "empty"}
          />
        ) : (
          <>
            {started.length ? (
              <ol className="divide-y">{started.map(renderRow)}</ol>
            ) : null}
            {upcoming.length ? (
              <details
                className="group border-t first:border-t-0"
                open={!started.length}
              >
                <summary className="flex cursor-pointer list-none items-center gap-2 bg-muted/40 px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <ChevronDown
                    aria-hidden
                    className="size-4 -rotate-90 transition-transform group-open:rotate-0 motion-reduce:transition-none"
                  />
                  {t("upcomingLessons")}
                  <span className="rounded-full bg-background px-1.5 text-xs tabular-nums">
                    {upcoming.length}
                  </span>
                </summary>
                <ol className="divide-y border-t">{upcoming.map(renderRow)}</ol>
              </details>
            ) : null}
          </>
        )}
      </DataPanel>
      <ActionDialog
        open={choice !== null}
        onOpenChange={(open) => {
          if (!open) setChoice(null);
        }}
        title={choice?.mode === "template" ? t("fromTemplate") : t("copyFrom")}
        submitLabel={t("create")}
        reason={false}
        onSubmit={async (form) => {
          if (!choice) return { ok: false as const, code: "JOURNAL_NOT_FOUND" };
          const body =
            choice.mode === "template"
              ? { templateId: String(form.get("templateId")) }
              : { sourceJournalId: String(form.get("sourceJournalId")) };
          const result = await apiRequest<{ id: string }>(
            `/api/m04/lessons/${choice.lessonId}/journal`,
            {
              method: "POST",
              body,
              idempotencyKey: idem.keyFor({ lessonId: choice.lessonId, body }),
            },
          );
          if (result.ok) router.push(`/giaovien/nhat-ky/${result.data.id}`);
          return result;
        }}
      >
        {choice?.mode === "template" ? (
          <label className="grid gap-1 text-sm font-medium">
            {t("fromTemplate")}
            <select
              name="templateId"
              required
              className="min-h-11 rounded-md border bg-background px-3"
            >
              {(templates.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="grid gap-1 text-sm font-medium">
            {t("selectSource")}
            <select
              name="sourceJournalId"
              required
              className="min-h-11 rounded-md border bg-background px-3"
            >
              {rows
                .filter((item) => item.journal && item.id !== choice?.lessonId)
                .map((item) => (
                  <option key={item.journal!.id} value={item.journal!.id}>
                    {item.code} ·{" "}
                    {item.journal!.publishedRevision?.title ||
                      item.journal!.draftRevision?.title}
                  </option>
                ))}
            </select>
          </label>
        )}
      </ActionDialog>
    </div>
  );
}

export function ClassJournalTab(props: ClassJournalTabProps) {
  return <JournalList classId={props.classId} readOnly={props.readOnly} />;
}
