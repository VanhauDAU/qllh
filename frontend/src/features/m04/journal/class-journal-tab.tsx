"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NotebookPen } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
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
  const rows = query.data ?? [];
  const filtered = rows.filter((row) => {
    const state = row.journal?.scheduledPublishAt
      ? "SCHEDULED"
      : (row.journal?.status ?? "NONE");
    return (
      (status === "ALL" || status === state) &&
      `${row.code} ${row.classroom.name} ${row.journal?.draftRevision?.title ?? ""} ${row.journal?.publishedRevision?.title ?? ""}`
        .toLocaleLowerCase()
        .includes(q.toLocaleLowerCase())
    );
  });
  const todos = rows.filter(
    (row) =>
      new Date(row.startsAt).getTime() <= Date.now() &&
      (!row.journal ||
        (row.journal.status === "DRAFT" && !row.journal.scheduledPublishAt)),
  ).length;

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
        <div className="rounded-xl border bg-card p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t("work")}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{todos}</p>
          <p className="text-sm text-muted-foreground">
            {t("noJournal")} · {t("draft")}
          </p>
        </div>
      )}
      <DataPanel title={heading ? undefined : t("title")}>
        <div className="flex flex-wrap gap-2 border-b p-3">
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("search")}</span>
            <Input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              placeholder={t("search")}
              className="min-h-11"
            />
          </label>
          <label>
            <span className="sr-only">{t("state")}</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="min-h-11 rounded-md border bg-background px-3 text-sm"
            >
              <option value="ALL">{t("all")}</option>
              <option value="NONE">{t("absent")}</option>
              <option value="DRAFT">{t("draft")}</option>
              <option value="SCHEDULED">{t("scheduled")}</option>
              <option value="PUBLISHED">{t("published")}</option>
              <option value="UNPUBLISHED">{t("unpublished")}</option>
            </select>
          </label>
        </div>
        {!filtered.length ? (
          <EmptyState
            title={rows.length ? t("noResults") : t("empty")}
            description={rows.length ? undefined : t("emptyHint")}
            mascot="empty"
          />
        ) : (
          <ul className="divide-y">
            {filtered.map((row) => {
              const state = row.journal?.scheduledPublishAt
                ? "SCHEDULED"
                : (row.journal?.status ?? "NONE");
              const label =
                state === "NONE"
                  ? t("absent")
                  : state === "DRAFT"
                    ? t("draft")
                    : state === "SCHEDULED"
                      ? t("scheduledAt").replace(
                          "{time}",
                          scheduleTime(
                            row.journal!.scheduledPublishAt!,
                            row.timezone,
                          ),
                        )
                      : state === "PUBLISHED"
                        ? t("published")
                        : t("unpublished");
              return (
                <li
                  key={row.id}
                  className="grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-3 p-4 sm:flex sm:flex-nowrap"
                >
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <NotebookPen className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {row.journal?.publishedRevision?.title ||
                        row.journal?.draftRevision?.title ||
                        row.code}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {row.code} · {row.classroom.name} ·{" "}
                      {date(row.startsAt, false, row.timezone)}
                    </p>
                  </div>
                  <StatusBadge
                    status={state}
                    label={label}
                    className="col-start-2 justify-self-start"
                  />
                  {row.journal ? (
                    <Button
                      variant="outline"
                      className="col-start-2 min-h-11 justify-self-start"
                      onClick={() =>
                        router.push(`/giaovien/nhat-ky/${row.journal!.id}`)
                      }
                    >
                      {t("open")}
                    </Button>
                  ) : !readOnly && row.status !== "CANCELLED" ? (
                    <div className="col-start-2 flex flex-wrap gap-2">
                      <Button
                        className="min-h-11"
                        disabled={creatingId === row.id}
                        onClick={() => void create(row.id)}
                      >
                        {t("write")}
                      </Button>
                      <details className="relative">
                        <summary
                          className="flex min-h-11 cursor-pointer items-center rounded-md border px-3"
                          aria-label={t("more")}
                        >
                          ⋯
                        </summary>
                        <div className="absolute right-0 z-20 mt-1 grid min-w-48 gap-1 rounded-lg border bg-popover p-1 shadow-lg">
                          <Button
                            variant="ghost"
                            onClick={() =>
                              setChoice({ lessonId: row.id, mode: "template" })
                            }
                          >
                            {t("fromTemplate")}
                          </Button>
                          <Button
                            variant="ghost"
                            onClick={() =>
                              setChoice({ lessonId: row.id, mode: "copy" })
                            }
                          >
                            {t("copyFrom")}
                          </Button>
                        </div>
                      </details>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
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
