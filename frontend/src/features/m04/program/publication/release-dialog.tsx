"use client";
import { useId, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { CalendarClock, Loader2, TriangleAlert } from "lucide-react";
import {
  PROGRAM_PUBLICATION_LIMITS as L,
  type ProgramBlockReason,
  type ProgramPublicContent,
  type ProgramReleaseMode,
} from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ApiQueryError, useApiQuery } from "@/lib/api-query";
import { readDraftBackup } from "@/lib/autosave/draft-backup";
import type { ProgramPolicy } from "../types";
import {
  ActionFeedback,
  ConfirmButton,
  Note,
  PreviewToggle,
} from "./dialog-parts";
import {
  FixedTimeField,
  ModeRadios,
  OffsetField,
  releaseOf,
  type Timing,
  type TimingMode,
} from "./timing-fields";
import { useConfirmedAction } from "./use-confirmed-action";
import { useProgramTime } from "./use-program-time";

/** `PUBLISH` gồm cả "ngay" và "hẹn": chọn thời điểm trong cùng một hộp. */
export type ReleaseKind =
  | "PUBLISH"
  | "RESCHEDULE"
  | "REPLACE_PENDING_CONTENT"
  | "CANCEL_PENDING"
  | "HIDE"
  | "SHOW_EXISTING";
export type ReleaseRequest = {
  kind: ReleaseKind;
  lessonIds: readonly string[];
  /** Chọn sẵn thời điểm, bỏ qua mặc định của lớp. */
  timing?: Partial<Timing> & { mode: TimingMode };
};
export type ReleaseItem = {
  lessonId: string;
  expectedDraftVersion: number;
  expectedPublicationVersion: number;
  expectedLessonVersion: number;
};

type PreviewItem = {
  lessonId: string;
  code: string;
  title: string | null;
  startsAt: string;
  eligible: boolean;
  reasons: ProgramBlockReason[];
  unchanged: boolean;
  mode: ProgramReleaseMode | null;
  dueAt: string | null;
  draftSavedAt: string | null;
  currentPublishedAt: string | null;
  willKeepCurrentVisible: boolean;
  replacedPending: { mode: ProgramReleaseMode; dueAt: string | null } | null;
  publicTitle: string | null;
  excerpt: string | null;
  publicPreview: ProgramPublicContent | null;
};
type Preview = {
  eligible: boolean;
  items: PreviewItem[];
  previewToken: string | null;
};
type Result = { changed: number; unchanged: number };

const TITLE = {
  PUBLISH: "m04PubDialogPublish",
  RESCHEDULE: "m04PubDialogReschedule",
  REPLACE_PENDING_CONTENT: "m04PubDialogReplace",
  CANCEL_PENDING: "m04PubDialogCancel",
  HIDE: "m04PubDialogHide",
  SHOW_EXISTING: "m04PubDialogShow",
} as const;
const DESCRIPTION = {
  PUBLISH: "m04PubDescPublish",
  RESCHEDULE: "m04PubDescReschedule",
  REPLACE_PENDING_CONTENT: "m04PubDescReplace",
  CANCEL_PENDING: "m04PubDescCancel",
  HIDE: "m04PubDescHide",
  SHOW_EXISTING: "m04PubDescShow",
} as const;
const CONFIRM = {
  RESCHEDULE: "m04PubConfirmReschedule",
  REPLACE_PENDING_CONTENT: "m04PubConfirmReplace",
  CANCEL_PENDING: "m04PubConfirmCancel",
  HIDE: "m04PubConfirmHide",
  SHOW_EXISTING: "m04PubConfirmShow",
} as const;
const DONE = {
  RESCHEDULE: "m04PubDoneRescheduled",
  REPLACE_PENDING_CONTENT: "m04PubDoneReplaced",
  CANCEL_PENDING: "m04PubDoneCancelled",
  HIDE: "m04PubDoneHidden",
  SHOW_EXISTING: "m04PubDoneShown",
} as const;

const SCHEDULE_MODES = [
  "BEFORE_START",
  "AT_START",
  "ON_COMPLETION",
  "FIXED_TIME",
] as const;
const isStale = (reason: ProgramBlockReason) => reason.endsWith("_STALE");

/**
 * Hộp công bố duy nhất cho một hoặc nhiều buổi (thiết kế 6.4, 6.5): lưu nốt bản
 * soạn → máy chủ xem trước → giáo viên xác nhận đúng những gì đang thấy. Không
 * ghi gì cho tới khi bấm nút xác nhận.
 *
 * Nơi dùng dựng component này khi mở và gỡ khi đóng, nên trạng thái luôn mới.
 */
export function ReleaseDialog({
  classId,
  timezone,
  policy,
  request,
  subtitle,
  loadItems,
  onClose,
  onDone,
  onExclude,
}: {
  classId: string;
  timezone: string;
  policy: ProgramPolicy;
  request: ReleaseRequest;
  subtitle: string;
  /** Lưu nốt bản soạn rồi đọc phiên bản mới nhất; null = chưa lưu được. */
  loadItems: (lessonIds: readonly string[]) => Promise<ReleaseItem[] | null>;
  onClose: () => void;
  onDone: () => void;
  /** Bỏ các buổi không đủ điều kiện khỏi lựa chọn ở danh sách. */
  onExclude?: (lessonIds: readonly string[]) => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const instance = useId();
  const { kind } = request;
  const bulk = request.lessonIds.length > 1 || Boolean(onExclude);
  const [ids, setIds] = useState<readonly string[]>(request.lessonIds);
  const [timing, setTiming] = useState<Timing>({
    mode:
      request.timing?.mode ??
      (policy.defaultMode === "MANUAL"
        ? kind === "RESCHEDULE"
          ? "BEFORE_START"
          : "NOW"
        : policy.defaultMode),
    offset:
      request.timing?.offset ??
      policy.defaultOffsetMinutes ??
      L.offsetMinutesDefault,
    date: request.timing?.date ?? "",
    time: request.timing?.time ?? "08:00",
    dst: null,
  });
  const patch = (next: Partial<Timing>) => {
    action.clearNotice();
    setTiming((value) => ({ ...value, ...next }));
  };

  const items = useQuery<ReleaseItem[], ApiQueryError>({
    queryKey: ["program-release-items", instance, ids],
    queryFn: async () => {
      const rows = await loadItems(ids);
      if (!rows) throw new ApiQueryError("NOT_SAVED");
      return rows;
    },
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  // Buổi khác còn phần soạn chỉ nằm trên máy này: máy chủ chưa có, không được
  // coi là "đã soạn" (6.5 bước 4).
  const usesDraft = kind === "PUBLISH" || kind === "REPLACE_PENDING_CONTENT";
  const backups =
    bulk && usesDraft && items.data
      ? ids.filter((id) => readDraftBackup(`lesson-plan:${id}`))
      : [];

  const picksTime = kind === "PUBLISH" || kind === "RESCHEDULE";
  const now = kind === "PUBLISH" && timing.mode === "NOW";
  const release = picksTime ? releaseOf(timing) : null;
  const body =
    items.data?.length && !backups.length && (!picksTime || now || release)
      ? {
          action:
            kind === "PUBLISH" ? (now ? "PUBLISH_NOW" : "SCHEDULE") : kind,
          items: items.data,
          ...(release ? { release } : {}),
          // Lịch cũ bị thay luôn được nêu rõ bên dưới trước khi xác nhận.
          ...(kind === "PUBLISH" ? { replacePending: true } : {}),
        }
      : null;
  const base = `/api/m04/classes/${encodeURIComponent(classId)}/program-publication`;
  const preview = useQuery<Preview, ApiQueryError>({
    queryKey: ["program-release-preview", instance, body],
    enabled: body !== null,
    queryFn: async () => {
      const result = await apiRequest<Preview>(`${base}/preview`, {
        body: body!,
      });
      if (!result.ok) throw new ApiQueryError(result.code, result.details);
      return result.data;
    },
    retry: false,
    placeholderData: keepPreviousData,
    // Mã xác nhận sống 5 phút: làm mới trước đó. Nội dung và phiên bản đã nằm
    // trong `body` nên lần làm mới không thể đổi sang bản chưa xem.
    staleTime: 240_000,
    refetchInterval: 240_000,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const action = useConfirmedAction<Result>({
    url: `${base}/actions`,
    refresh: async () => {
      const before = JSON.stringify(items.data);
      const fresh = await items.refetch();
      if (!fresh.data || fresh.isError) return null;
      const changed = JSON.stringify(fresh.data) !== before;
      if (!changed) await preview.refetch();
      return changed;
    },
    onDone: (result) => {
      toast.success(
        bulk
          ? t("m04PubDoneBulk", {
              changed: result.changed,
              unchanged: result.unchanged,
            })
          : t(
              kind === "PUBLISH"
                ? now
                  ? "m04PubDonePublished"
                  : "m04PubDoneScheduled"
                : DONE[kind],
            ),
      );
      onDone();
      onClose();
    },
  });

  const busy = action.phase === "sending";
  const data = body ? preview.data : undefined;
  const single = !bulk ? data?.items[0] : undefined;
  const dstKind =
    preview.error?.code === "DST_CHOICE_REQUIRED"
      ? ((preview.error.details?.kind as "GAP" | "OVERLAP") ?? "GAP")
      : null;
  const blocked = data?.items.filter((item) => !item.eligible) ?? [];
  const allUnchanged =
    Boolean(data?.eligible) && data!.items.every((item) => item.unchanged);
  const loading =
    items.isFetching ||
    (body !== null && (preview.isPending || preview.isPlaceholderData));
  const exclude = (removed: readonly string[]) => {
    const gone = new Set(removed);
    setIds((value) => value.filter((id) => !gone.has(id)));
    onExclude?.(removed);
  };
  const ready =
    !loading &&
    Boolean(data?.eligible && data.previewToken) &&
    !preview.error &&
    !allUnchanged &&
    action.phase === "idle";

  const confirmText =
    kind === "PUBLISH"
      ? now
        ? single?.currentPublishedAt
          ? t("m04PubConfirmUpdate")
          : t("m04PubConfirmNow")
        : t("m04PubConfirmSchedule")
      : t(CONFIRM[kind]);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Đang gửi: không cho đóng để khỏi tưởng là chưa thực hiện.
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[92dvh] flex-col sm:max-w-lg"
        aria-busy={busy || loading}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="leading-snug">{t(TITLE[kind])}</DialogTitle>
          <p className="text-sm font-medium break-words">
            {bulk ? t("m04PubLessonCount", { count: ids.length }) : subtitle}
          </p>
          <DialogDescription>{t(DESCRIPTION[kind])}</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-1 pb-1">
          <ActionFeedback
            phase={action.phase}
            notice={action.notice}
            onCheck={() => void action.check()}
          />
          {items.error ? (
            <Note tone="error" focus>
              <p>
                {items.error.code === "NOT_SAVED"
                  ? t("m04PubNotSaved")
                  : errorText(items.error.code)}
              </p>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => void items.refetch()}
              >
                {t("retry")}
              </Button>
            </Note>
          ) : null}
          {backups.length ? (
            <Note tone="error">
              <p>
                {t("m04PubBulkBackup", {
                  codes: backups
                    .map(
                      (id) =>
                        preview.data?.items.find((row) => row.lessonId === id)
                          ?.code ?? id,
                    )
                    .join(", "),
                })}
              </p>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => exclude(backups)}
              >
                {t("m04PubBulkBackupExclude")}
              </Button>
            </Note>
          ) : null}

          {picksTime ? (
            <ModeRadios<TimingMode>
              legend={t("m04PubWhen")}
              modes={
                kind === "PUBLISH" ? ["NOW", ...SCHEDULE_MODES] : SCHEDULE_MODES
              }
              value={timing.mode}
              onChange={(mode) => patch({ mode })}
              disabled={action.phase !== "idle"}
              extra={(mode) =>
                mode === "BEFORE_START" ? (
                  <OffsetField
                    value={timing.offset}
                    onChange={(offset) => patch({ offset })}
                  />
                ) : mode === "FIXED_TIME" ? (
                  <FixedTimeField
                    timing={timing}
                    timezone={timezone}
                    dstKind={dstKind}
                    onChange={patch}
                  />
                ) : mode === "ON_COMPLETION" ? (
                  <p className="text-xs text-muted-foreground">
                    {t("m04PubOnCompletionHint")}
                  </p>
                ) : null
              }
            />
          ) : null}

          {preview.error && !dstKind ? (
            <Note tone="error">
              <p>{errorText(preview.error.code)}</p>
              <Button
                variant="outline"
                className="min-h-11"
                onClick={() => void preview.refetch()}
              >
                {t("retry")}
              </Button>
            </Note>
          ) : null}

          {!data && loading && !items.error ? (
            <div className="grid gap-2" aria-hidden>
              <Skeleton className="h-11" />
              <Skeleton className="h-20" />
            </div>
          ) : null}

          {single ? (
            <SingleSummary
              item={single}
              kind={kind}
              now={now}
              stale={preview.isPlaceholderData}
              timezone={timezone}
              onUseNow={
                kind === "PUBLISH" ? () => patch({ mode: "NOW" }) : undefined
              }
              onReload={() => void items.refetch()}
            />
          ) : bulk && data ? (
            <BulkSummary
              items={data.items}
              blocked={blocked}
              fixed={timing.mode === "FIXED_TIME" && picksTime}
              showTime={picksTime}
              timezone={timezone}
              onExclude={() => exclude(blocked.map((item) => item.lessonId))}
              onReload={() => void items.refetch()}
            />
          ) : null}
        </div>

        <DialogFooter className="items-stretch sm:items-center">
          {loading || busy ? (
            <span
              role="status"
              className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground sm:mr-auto"
            >
              <Loader2 aria-hidden className="size-3.5 animate-spin" />
              {t(busy ? "m04PubSending" : "m04PubChecking")}
            </span>
          ) : null}
          <Button
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={onClose}
          >
            {t("m04PubBack")}
          </Button>
          <ConfirmButton
            busy={busy}
            disabled={!ready}
            destructive={kind === "HIDE"}
            onClick={() => void action.send(body!, data!.previewToken!)}
          >
            {confirmText}
          </ConfirmButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function useReasonText() {
  const t = useTranslations();
  return (reason: ProgramBlockReason) =>
    t(
      isStale(reason)
        ? "m04PubBlock_STALE"
        : `m04PubBlock_${reason as "NO_PENDING"}`,
    );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function SingleSummary({
  item,
  kind,
  now,
  stale,
  timezone,
  onUseNow,
  onReload,
}: {
  item: PreviewItem;
  kind: ReleaseKind;
  now: boolean;
  /** Đang tính lại theo lựa chọn mới: làm mờ phần cũ. */
  stale: boolean;
  timezone: string;
  onUseNow?: () => void;
  onReload: () => void;
}) {
  const t = useTranslations();
  const reasonText = useReasonText();
  const time = useProgramTime(timezone);
  const documents = useApiQuery<{
    items: Array<{ shareState: string | null }>;
  }>(
    kind === "PUBLISH"
      ? `/api/m04/lessons/${encodeURIComponent(item.lessonId)}/documents`
      : null,
  ).data?.items;
  const shared =
    documents?.filter((row) => row.shareState === "ACTIVE").length ?? 0;
  const device = item.dueAt ? time.device(item.dueAt) : null;
  const usesDraft = kind === "PUBLISH" || kind === "REPLACE_PENDING_CONTENT";
  const showsTime = kind === "PUBLISH" || kind === "RESCHEDULE";
  return (
    <div
      className={cn("grid gap-3 transition-opacity", stale && "opacity-50")}
      aria-busy={stale}
    >
      {item.reasons.length ? (
        <Note tone="error">
          {item.reasons.map((reason) => (
            <p key={reason}>{reasonText(reason)}</p>
          ))}
          {item.reasons.includes("TIME_PASSED") && onUseNow ? (
            <Button variant="outline" className="min-h-11" onClick={onUseNow}>
              {t("m04PubUseNow")}
            </Button>
          ) : item.reasons.some(isStale) ? (
            <Button variant="outline" className="min-h-11" onClick={onReload}>
              {t("m04PubReload")}
            </Button>
          ) : null}
        </Note>
      ) : null}
      {item.unchanged ? (
        <Note>
          <p>
            {t(
              kind === "RESCHEDULE"
                ? "m04PubUnchangedSchedule"
                : "m04PubUnchanged",
            )}
          </p>
        </Note>
      ) : null}
      {item.currentPublishedAt && kind === "PUBLISH" && !item.unchanged ? (
        <Note>
          <p>
            {t("m04PubCurrentStays", {
              time: time.full(item.currentPublishedAt),
            })}
          </p>
        </Note>
      ) : null}
      {item.replacedPending && (kind === "PUBLISH" || kind === "HIDE") ? (
        <Note tone="warning">
          <p>
            {t(
              kind === "HIDE"
                ? "m04PubHideAlsoCancels"
                : "m04PubReplacesPending",
              { time: time.pending(item.replacedPending) },
            )}
          </p>
        </Note>
      ) : null}
      {showsTime || usesDraft ? (
        <dl className="grid gap-2 rounded-lg border p-3 text-sm">
          {showsTime && !item.reasons.includes("TIME_PASSED") ? (
            <Row label={t("m04PubExpected")}>
              <span className="font-medium">
                {now
                  ? t("m04PubExpectedNow")
                  : item.dueAt
                    ? `${time.full(item.dueAt)} (${timezone})`
                    : t("m04PubExpectedAfter")}
              </span>
              {device && !now ? (
                <span className="block text-xs text-muted-foreground">
                  {t("m04PubDeviceTime", { time: device })}
                </span>
              ) : null}
            </Row>
          ) : null}
          {usesDraft && item.draftSavedAt ? (
            <Row label={t("m04PubSavedAt")}>
              {t("m04PubSavedAtValue", { time: time.full(item.draftSavedAt) })}
            </Row>
          ) : null}
        </dl>
      ) : null}
      {item.publicPreview && kind !== "CANCEL_PENDING" && kind !== "HIDE" ? (
        <PreviewToggle content={item.publicPreview} />
      ) : null}
      {documents?.length ? (
        <p className="text-xs text-muted-foreground">
          {t("m04PubDocumentsCount", {
            shared,
            unshared: documents.length - shared,
          })}
        </p>
      ) : kind === "PUBLISH" ? (
        <p className="text-xs text-muted-foreground">
          {t("m04PubDocumentsNote")}
        </p>
      ) : null}
    </div>
  );
}

function BulkSummary({
  items,
  blocked,
  fixed,
  showTime,
  timezone,
  onExclude,
  onReload,
}: {
  items: readonly PreviewItem[];
  blocked: readonly PreviewItem[];
  fixed: boolean;
  showTime: boolean;
  timezone: string;
  onExclude: () => void;
  onReload: () => void;
}) {
  const t = useTranslations();
  const reasonText = useReasonText();
  const time = useProgramTime(timezone);
  const stale = blocked.some((item) => item.reasons.some(isStale));
  const none = blocked.length === items.length;
  const due = items.find((item) => item.dueAt)?.dueAt;
  return (
    <div className="grid gap-3">
      {blocked.length ? (
        <Note tone="error">
          <p className="font-medium">
            {none
              ? t("m04PubBulkNoneLeft")
              : t("m04PubBulkBlocked", { count: blocked.length })}
          </p>
          {stale ? (
            <Button variant="outline" className="min-h-11" onClick={onReload}>
              {t("m04PubReload")}
            </Button>
          ) : none ? null : (
            <Button variant="outline" className="min-h-11" onClick={onExclude}>
              {t("m04PubBulkExclude", { count: blocked.length })}
            </Button>
          )}
        </Note>
      ) : null}
      {showTime && items.some((item) => item.mode) ? (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <CalendarClock aria-hidden className="mt-0.5 size-4 shrink-0" />
          {fixed && due
            ? t("m04PubExpectedSame", {
                time: `${time.full(due)} (${timezone})`,
              })
            : t("m04PubExpectedEach")}
        </p>
      ) : null}
      <ul className="divide-y rounded-lg border">
        {[...blocked, ...items.filter((item) => item.eligible)].map((item) => (
          <li key={item.lessonId} className="grid gap-0.5 px-3 py-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate font-medium">
                {item.publicTitle ||
                  item.title ||
                  t("m04ProgramLessonCode", { code: item.code })}
              </span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">
                {item.code}
              </span>
            </div>
            {item.reasons.length ? (
              <span className="flex items-start gap-1 text-xs text-destructive">
                <TriangleAlert
                  aria-hidden
                  className="mt-0.5 size-3.5 shrink-0"
                />
                {item.reasons.map(reasonText).join(" ")}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                {[
                  item.unchanged
                    ? t("m04PubUnchangedShort")
                    : showTime
                      ? item.dueAt
                        ? time.full(item.dueAt)
                        : item.mode
                          ? t("m04PubShortAfter")
                          : t("m04PubOpensNow")
                      : null,
                  item.replacedPending
                    ? t("m04PubReplacesPending", {
                        time: time.pending(item.replacedPending),
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        {t("m04PubDocumentsNote")}
      </p>
    </div>
  );
}
