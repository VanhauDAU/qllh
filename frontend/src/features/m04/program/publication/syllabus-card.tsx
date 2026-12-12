"use client";
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  BookMarked,
  Eye,
  EyeOff,
  History,
  Lock,
  MoreHorizontal,
  Send,
} from "lucide-react";
import {
  LESSON_PLAN_LIMITS as L,
  normalizePublicText,
  type SyllabusAction,
} from "@qllh/domain/client";
import { AutosaveConflictNotice } from "@/components/autosave-conflict-notice";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { useVersionedAutosave } from "@/lib/autosave/use-versioned-autosave";
import { card } from "../plan-view";
import { SaveIndicator } from "../save-indicator";
import type { ClassSyllabusData } from "../types";
import { HistoryPanel } from "./history-panel";
import { PublicationState } from "./state-label";
import { SyllabusDialog } from "./syllabus-dialog";
import { useProgramTime } from "./use-program-time";

type Props = {
  classId: string;
  timezone: string;
  readOnly: boolean;
  /** Vừa lưu hoặc vừa công bố: làm mới danh sách và số liệu. */
  onChanged: () => unknown;
};

/** Tổng quan lớp: soạn (tự lưu) và công bố, hai trạng thái tách nhau (6.6). */
export function SyllabusCard(props: Props) {
  const t = useTranslations();
  const errorText = useErrorText();
  const query = useApiQuery<ClassSyllabusData>(
    `/api/m04/classes/${encodeURIComponent(props.classId)}/syllabus`,
  );
  useLiveRefresh(["program"], () => query.refetch());
  // Chỉ dựng form khi đã có bản mới nhất, để không soạn trên phiên bản cũ.
  if (query.data && query.isFetchedAfterMount)
    return (
      <SyllabusForm
        {...props}
        data={query.data}
        refetch={() => query.refetch()}
      />
    );
  if (query.error && !query.isFetching)
    return (
      <MascotNotice
        variant="error"
        density="compact"
        title={errorText(query.error.code)}
        action={
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => void query.refetch()}
          >
            {t("retry")}
          </Button>
        }
      />
    );
  return <Skeleton className="h-64 rounded-xl" />;
}

function SyllabusForm({
  classId,
  timezone,
  readOnly,
  onChanged,
  data,
  refetch,
}: Props & { data: ClassSyllabusData; refetch: () => Promise<unknown> }) {
  const t = useTranslations();
  const id = useId();
  const time = useProgramTime(timezone);
  const url = `/api/m04/classes/${encodeURIComponent(classId)}/syllabus`;
  const writable = data.writable && !readOnly;
  const [dialog, setDialog] = useState<SyllabusAction | null>(null);
  const [history, setHistory] = useState(false);
  const autosave = useVersionedAutosave<string>({
    initial: data.overview,
    version: data.version,
    save: (value, expectedVersion) =>
      apiRequest<{ version: number }>(url, {
        method: "PUT",
        body: { overview: value, expectedVersion },
      }),
    staleCode: "SYLLABUS_STALE",
    // Xung đột: giữ bản đang soạn, lấy bản server mới nhất để giáo viên chọn.
    fetchLatest: async () => {
      const latest = await apiRequest<ClassSyllabusData>(url);
      return latest.ok
        ? { value: latest.data.overview, version: latest.data.version }
        : null;
    },
    backupKey: writable ? `syllabus:${classId}` : undefined,
    onSaved: onChanged,
    remote: { value: data.overview, version: data.version },
  });
  const value = autosave.value;
  const { publication } = data;
  const changed =
    publication.currentOverview !== null &&
    normalizePublicText(value) !==
      normalizePublicText(publication.currentOverview);
  const published = publication.publishedAt
    ? time.full(publication.publishedAt)
    : "";
  const empty = !value.trim();
  const action: SyllabusAction | null =
    publication.visibility === "HIDDEN"
      ? "SHOW_EXISTING"
      : publication.visibility === "NEVER" || changed
        ? "PUBLISH_NOW"
        : null;
  const canPublish = data.publishable && !readOnly;

  return (
    <section className={cn(card, "grid content-start gap-3 p-4")}>
      <div className="flex min-h-11 items-center justify-between gap-2">
        {writable ? (
          <label
            htmlFor={id}
            className="flex items-center gap-2 text-base font-semibold"
          >
            <BookMarked aria-hidden className="size-4 text-muted-foreground" />
            {t("m04ProgramSyllabus")}
          </label>
        ) : (
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <BookMarked aria-hidden className="size-4 text-muted-foreground" />
            {t("m04ProgramSyllabus")}
          </h3>
        )}
        <div className="flex items-center gap-2">
          {writable ? (
            <SaveIndicator status={autosave.status} onRetry={autosave.retry} />
          ) : (
            <Lock aria-hidden className="size-4 text-muted-foreground" />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("m04PubSyllabusMenu")}
              render={
                <Button variant="ghost" size="icon" className="size-11" />
              }
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {canPublish && publication.visibility === "HIDDEN" && !empty ? (
                <DropdownMenuItem
                  className="min-h-11"
                  onClick={() => setDialog("PUBLISH_NOW")}
                >
                  <Send />
                  {t("m04PubPublishDraft")}
                </DropdownMenuItem>
              ) : null}
              {canPublish && publication.visibility === "VISIBLE" ? (
                <DropdownMenuItem
                  className="min-h-11"
                  onClick={() => setDialog("HIDE")}
                >
                  <EyeOff />
                  {t("m04PubSyllabusHide")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className="min-h-11"
                onClick={() => setHistory((open) => !open)}
              >
                <History />
                {t("m04PubTabHistory")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {writable && autosave.conflict ? (
        <AutosaveConflictNotice onResolve={autosave.resolve} />
      ) : null}

      {writable ? (
        <div className="grid gap-1.5">
          <p id={`${id}-hint`} className="text-sm text-muted-foreground">
            {t("m04ProgramSyllabusHint")}
          </p>
          <Textarea
            id={id}
            aria-describedby={`${id}-hint`}
            value={value}
            maxLength={L.syllabusMax}
            rows={6}
            placeholder={t("m04ProgramSyllabusPlaceholder")}
            className="max-h-[60vh]"
            onChange={(event) => autosave.update(event.target.value)}
            onBlur={autosave.onBlur}
          />
          {value.length >= L.syllabusMax * 0.8 ? (
            <span className="justify-self-end text-xs text-muted-foreground tabular-nums">
              {value.length}/{L.syllabusMax}
            </span>
          ) : null}
        </div>
      ) : (
        <p
          className={cn(
            "text-sm break-words whitespace-pre-line",
            empty && "text-muted-foreground",
          )}
        >
          {empty ? t("m04ProgramSyllabusEmpty") : value}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t pt-3">
        <div className="grid min-w-0 flex-1 basis-60 gap-0.5">
          <PublicationState
            state={
              publication.visibility === "VISIBLE" && changed
                ? "VISIBLE_CHANGED"
                : publication.visibility
            }
            timezone={timezone}
            className="text-sm"
          />
          <p className="text-sm text-muted-foreground">
            {publication.visibility === "NEVER"
              ? t("m04PubSyllabusNever")
              : publication.visibility === "HIDDEN"
                ? t("m04PubHiddenHint")
                : changed
                  ? t("m04PubChangedHint", { time: published })
                  : t("m04PubVisibleAt", { time: published })}
          </p>
        </div>
        {action && canPublish ? (
          <Button
            className="min-h-11 max-sm:w-full"
            disabled={action === "PUBLISH_NOW" && empty}
            onClick={() => setDialog(action)}
          >
            {action === "SHOW_EXISTING" ? (
              <Eye aria-hidden />
            ) : (
              <Send aria-hidden />
            )}
            {t(
              action === "SHOW_EXISTING"
                ? "m04PubSyllabusShow"
                : publication.visibility === "NEVER"
                  ? "m04PubSyllabusPublish"
                  : "m04PubSyllabusUpdate",
            )}
          </Button>
        ) : null}
      </div>

      {history ? (
        <div className="grid gap-2 border-t pt-3">
          <h4 className="text-sm font-semibold">{t("m04PubTabHistory")}</h4>
          <HistoryPanel url={`${url}/publications`} timezone={timezone} />
        </div>
      ) : null}
      {dialog ? (
        <SyllabusDialog
          classId={classId}
          timezone={timezone}
          action={dialog}
          flush={autosave.flush}
          onClose={() => setDialog(null)}
          onDone={() => {
            void refetch();
            void onChanged();
          }}
        />
      ) : null}
    </section>
  );
}
