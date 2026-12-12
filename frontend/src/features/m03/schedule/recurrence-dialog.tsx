"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CalendarPlus, Eye } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { WeekdayPicker } from "@/features/m02/classrooms/form-fields";
import { localDateKey, useLessonTime } from "./schedule-parts";

type Rule = {
  schemaVersion: 1;
  intervalWeeks: number;
  slots: Array<{ weekday: number; startLocal: string; durationMin: number }>;
  end: { count: number } | { untilDate: string };
  skipHolidays: boolean;
  exclusions: string[];
  dstChoices: Record<string, string>;
};

type PreviewRow = {
  localDate: string;
  startLocal: string;
  endLocal: string | null;
  startsAt: string | null;
  viewer: { date: string; time: string } | null;
  dst: "GAP" | "OVERLAP" | null;
  dstChoice: string | null;
  flags: string[];
  conflicts: Array<{ code: string; classCode: string; className: string }>;
  studentConflicts: number;
};

type Preview = {
  timezone: string;
  rows: PreviewRow[];
  lessonCount: number;
  blocking: {
    dstRequired: number;
    past: number;
    conflicts: number;
    batchExceeded: boolean;
    classExceeded: boolean;
    horizonExceeded: boolean;
  };
  limits: { perBatch: number; perClass: number; existing: number };
  hash: string;
};

const flagTone: Record<string, string> = {
  HOLIDAY_SKIPPED: "text-muted-foreground",
  DST_SKIPPED: "text-muted-foreground",
  DST_CHOICE_REQUIRED: "text-amber-700 dark:text-amber-300",
  CONFLICT: "text-destructive",
  DRAFT_CONFLICT: "text-amber-700 dark:text-amber-300",
  GAP_WARNING: "text-amber-700 dark:text-amber-300",
  STUDENT_CONFLICT: "text-amber-700 dark:text-amber-300",
  PAST: "text-amber-700 dark:text-amber-300",
};

const flagLabel = {
  HOLIDAY_SKIPPED: "m03ScheduleFlagHoliday",
  DST_SKIPPED: "m03ScheduleFlagDstSkipped",
  DST_CHOICE_REQUIRED: "m03ScheduleFlagDst",
  CONFLICT: "m03ScheduleFlagConflict",
  DRAFT_CONFLICT: "m03ScheduleFlagDraftConflict",
  GAP_WARNING: "m03ScheduleFlagGap",
  STUDENT_CONFLICT: "m03ScheduleFlagStudents",
  PAST: "m03ScheduleFlagPast",
} as const;

/**
 * Tạo lịch lặp (SCHEDULE-001–023): nhập quy tắc → xem trước từng buổi (ngày
 * nghỉ, DST, trùng lịch, học viên trùng) → tạo nháp hoặc tạo và công bố.
 * Server so `previewHash`: dữ liệu đổi sau lần xem trước thì yêu cầu xem lại.
 */
export function RecurrenceDialog({
  classId,
  open,
  onOpenChange,
  onCreated,
}: {
  classId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const idempotency = useIdempotencyKey();
  const time = useLessonTime();
  const ids = {
    days: useId(),
    interval: useId(),
    end: useId(),
    past: useId(),
  };
  const [startDate, setStartDate] = useState("");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [startLocal, setStartLocal] = useState("19:00");
  const [duration, setDuration] = useState("90");
  const [intervalWeeks, setIntervalWeeks] = useState("1");
  const [endKind, setEndKind] = useState<"count" | "until">("count");
  const [count, setCount] = useState("12");
  const [untilDate, setUntilDate] = useState("");
  const [skipHolidays, setSkipHolidays] = useState(true);
  const [dstChoices, setDstChoices] = useState<Record<string, string>>({});
  const [pastReason, setPastReason] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  // Mở sẵn theo lịch dự kiến của lớp (nếu có).
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void apiRequest<{
      planned: { localStartDate: string; rule: Rule } | null;
    }>(`/api/m03/classes/${classId}/schedule`).then((result) => {
      if (!alive || !result.ok || !result.data.planned) return;
      const { rule, localStartDate } = result.data.planned;
      setStartDate(localStartDate);
      setWeekdays(rule.slots.map((slot) => slot.weekday));
      setStartLocal(rule.slots[0]?.startLocal ?? "19:00");
      setDuration(String(rule.slots[0]?.durationMin ?? 90));
      if ("count" in rule.end) {
        setEndKind("count");
        setCount(String(rule.end.count));
      } else {
        setEndKind("until");
        setUntilDate(rule.end.untilDate);
      }
    });
    return () => {
      alive = false;
    };
  }, [open, classId]);

  const rule = useMemo<Rule | null>(() => {
    const minutes = Number(duration);
    if (!startDate || weekdays.length === 0 || !startLocal || !(minutes > 0))
      return null;
    if (endKind === "until" && !untilDate) return null;
    if (endKind === "count" && !(Number(count) > 0)) return null;
    return {
      schemaVersion: 1,
      intervalWeeks: Math.max(1, Number(intervalWeeks) || 1),
      slots: [...weekdays]
        .sort()
        .map((weekday) => ({ weekday, startLocal, durationMin: minutes })),
      end:
        endKind === "count"
          ? { count: Number(count) }
          : { untilDate: untilDate },
      skipHolidays,
      exclusions: [],
      dstChoices,
    };
  }, [
    startDate,
    weekdays,
    startLocal,
    duration,
    intervalWeeks,
    endKind,
    count,
    untilDate,
    skipHolidays,
    dstChoices,
  ]);

  // Đổi quy tắc → bản xem trước cũ không còn đúng. Riêng lựa chọn DST thì
  // xem trước lại ngay (hash phụ thuộc quy tắc đầy đủ).
  const baseKey = rule ? JSON.stringify({ ...rule, dstChoices: null }) : "";
  useEffect(() => setPreview(null), [baseKey]);

  const viewerTimezone =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : undefined;

  async function runPreview(choices = dstChoices) {
    if (!rule) return;
    setBusy(true);
    const result = await apiRequest<Preview>(
      `/api/m03/classes/${classId}/schedule/preview`,
      {
        body: {
          localStartDate: startDate,
          rule: { ...rule, dstChoices: choices },
          viewerTimezone,
        },
      },
    );
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    setPreview(result.data);
  }

  async function create(publish: boolean) {
    if (!rule || !preview) return;
    setBusy(true);
    const body = {
      localStartDate: startDate,
      rule,
      previewHash: preview.hash,
      publish,
      pastReason: pastReason.trim() || undefined,
    };
    const result = await apiRequest<{
      created: number;
      published: number;
      drafts: number;
    }>(`/api/m03/classes/${classId}/schedule`, {
      body,
      idempotencyKey: idempotency.keyFor({ classId, body }),
    });
    setBusy(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      if (result.code === "PREVIEW_STALE") void runPreview();
      return;
    }
    idempotency.reset();
    toast.success(
      t("m03ScheduleCreated", {
        created: result.data.created,
        published: result.data.published,
        drafts: result.data.drafts,
      }),
    );
    onOpenChange(false);
    setPreview(null);
    onCreated();
  }

  const blocking = preview?.blocking;
  // Ngày bắt đầu đã qua → hiện ô lý do ngay, không đợi xem trước.
  const today = localDateKey(new Date(), viewerTimezone ?? "UTC");
  const needsPastReason =
    (startDate !== "" && startDate < today) || (blocking?.past ?? 0) > 0;
  const missingPastReason =
    Boolean(blocking && blocking.past > 0) && !pastReason.trim();
  const blocked = Boolean(
    blocking &&
    (blocking.dstRequired > 0 ||
      blocking.batchExceeded ||
      blocking.classExceeded ||
      blocking.horizonExceeded ||
      missingPastReason ||
      preview!.lessonCount === 0),
  );
  // Vì sao nút tạo còn khóa: nói rõ ở chân hộp thoại.
  const footerHint = !rule
    ? t("m03ScheduleNeedRule")
    : !preview
      ? t("m03ScheduleNeedPreview")
      : missingPastReason
        ? t("m03ScheduleNeedPastReason", { count: blocking!.past })
        : blocking && blocking.dstRequired > 0
          ? t("m03ScheduleNeedDst", { count: blocking.dstRequired })
          : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl [@media(max-height:32rem)]:overflow-y-auto"
      >
        <DialogHeader className="shrink-0 border-b py-4 pr-12 pl-4 sm:pl-5">
          <DialogTitle>{t("m03ScheduleCreateRecurrence")}</DialogTitle>
          <DialogDescription>
            {t("m03ScheduleCreateRecurrenceHint")}
          </DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 grid-cols-1 gap-4 overflow-y-auto px-4 py-4 sm:gap-5 sm:px-5 [@media(max-height:32rem)]:shrink-0 [@media(max-height:32rem)]:overflow-visible">
          <div className="grid gap-1.5">
            <span id={ids.days} className="text-sm font-medium">
              {t("m03ScheduleWeekdays")}
            </span>
            <WeekdayPicker
              id={`${ids.days}-picker`}
              labelledBy={ids.days}
              value={weekdays}
              onChange={setWeekdays}
            />
          </div>
          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4">
            <LabeledInput
              fieldClassName="col-span-2 sm:col-span-1"
              label={t("m03ScheduleStartDate")}
              type="date"
              value={startDate}
              onChange={setStartDate}
            />
            <LabeledInput
              label={t("m03ScheduleStartTime")}
              type="time"
              value={startLocal}
              onChange={setStartLocal}
            />
            <LabeledInput
              label={t("m03ScheduleDuration")}
              type="number"
              inputMode="numeric"
              min={5}
              max={720}
              value={duration}
              onChange={setDuration}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="grid gap-1.5">
              <label htmlFor={ids.interval} className="text-sm font-medium">
                {t("m03ScheduleRepeat")}
              </label>
              <NativeSelect
                id={ids.interval}
                className="w-full"
                value={intervalWeeks}
                onChange={(event) => setIntervalWeeks(event.target.value)}
              >
                {[1, 2, 3, 4].map((weeks) => (
                  <NativeSelectOption key={weeks} value={String(weeks)}>
                    {t("m03ScheduleEveryWeeks", { count: weeks })}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <span id={ids.end} className="text-sm font-medium">
                {t("m03ScheduleEnds")}
              </span>
              <div
                role="group"
                aria-labelledby={ids.end}
                className={cn(
                  "grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)]",
                  endKind === "count" &&
                    "grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
                )}
              >
                <NativeSelect
                  aria-label={t("m03ScheduleEnds")}
                  className="w-full"
                  value={endKind}
                  onChange={(event) =>
                    setEndKind(event.target.value as "count" | "until")
                  }
                >
                  <NativeSelectOption value="count">
                    {t("m03ScheduleEndCount")}
                  </NativeSelectOption>
                  <NativeSelectOption value="until">
                    {t("m03ScheduleEndUntil")}
                  </NativeSelectOption>
                </NativeSelect>
                {endKind === "count" ? (
                  <Input
                    aria-label={t("m03ScheduleEndCount")}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    value={count}
                    onChange={(event) => setCount(event.target.value)}
                  />
                ) : (
                  <Input
                    aria-label={t("m03ScheduleEndUntil")}
                    type="date"
                    value={untilDate}
                    onChange={(event) => setUntilDate(event.target.value)}
                  />
                )}
              </div>
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[var(--primary)]"
              checked={skipHolidays}
              onChange={(event) => setSkipHolidays(event.target.checked)}
            />
            {t("m03ScheduleSkipHolidays")}
          </label>

          {needsPastReason ? (
            <div className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-400/30 dark:bg-amber-400/10">
              <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                <span>
                  {blocking && blocking.past > 0
                    ? t("m03SchedulePastWarning", { count: blocking.past })
                    : t("m03SchedulePastStart")}
                </span>
              </p>
              <label htmlFor={ids.past} className="text-sm font-medium">
                {t("m03SchedulePastReason")}
                <span aria-hidden className="text-destructive">
                  {" "}
                  *
                </span>
              </label>
              <Textarea
                id={ids.past}
                rows={2}
                maxLength={500}
                required
                aria-invalid={missingPastReason || undefined}
                placeholder={t("m03SchedulePastReasonPlaceholder")}
                className="bg-background"
                value={pastReason}
                onChange={(event) => setPastReason(event.target.value)}
              />
            </div>
          ) : null}

          {preview ? (
            <section className="grid gap-3" aria-live="polite">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="secondary">
                  {t("m03SchedulePreviewCount", { count: preview.lessonCount })}
                </Badge>
                <span className="text-muted-foreground">
                  {t("m03ScheduleTimezoneNote", { timezone: preview.timezone })}
                </span>
              </div>
              {blocking && blocking.batchExceeded ? (
                <Warning>
                  {t("m03ScheduleBatchExceeded", {
                    max: preview.limits.perBatch,
                  })}
                </Warning>
              ) : null}
              {blocking?.classExceeded ? (
                <Warning>
                  {t("m03ScheduleClassExceeded", {
                    max: preview.limits.perClass,
                  })}
                </Warning>
              ) : null}
              {blocking?.horizonExceeded ? (
                <Warning>{t("m03ScheduleHorizonExceeded")}</Warning>
              ) : null}
              {blocking && blocking.conflicts > 0 ? (
                <Warning>
                  {t("m03ScheduleConflictsStayDraft", {
                    count: blocking.conflicts,
                  })}
                </Warning>
              ) : null}
              <ol className="divide-y rounded-lg border sm:max-h-72 sm:overflow-y-auto">
                {preview.rows.map((row) => {
                  const key = `${row.localDate} ${row.startLocal}`;
                  const muted =
                    row.flags.includes("HOLIDAY_SKIPPED") ||
                    row.flags.includes("DST_SKIPPED");
                  return (
                    <li
                      key={key}
                      className={cn(
                        "grid gap-1 px-3 py-2 text-sm sm:grid-cols-[11rem_7rem_1fr] sm:items-center",
                        muted && "text-muted-foreground line-through",
                      )}
                    >
                      <span className="font-medium">
                        {time.localDay(row.localDate)}
                      </span>
                      <span className="tabular-nums">
                        {row.startLocal}–{row.endLocal ?? "—"}
                        {row.viewer && row.viewer.time !== row.startLocal ? (
                          <span className="block text-xs text-muted-foreground no-underline">
                            {t("m03ScheduleViewerTime", {
                              time: row.viewer.time,
                            })}
                          </span>
                        ) : null}
                      </span>
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {row.flags.map((flag) => (
                          <span
                            key={flag}
                            className={cn(
                              "text-xs font-medium",
                              flagTone[flag],
                            )}
                          >
                            {t(flagLabel[flag as keyof typeof flagLabel], {
                              count: row.studentConflicts,
                              code: row.conflicts[0]?.classCode ?? "",
                            })}
                          </span>
                        ))}
                        {row.dst ? (
                          <NativeSelect
                            size="sm"
                            aria-label={t("m03ScheduleDstChoice")}
                            value={dstChoices[key] ?? ""}
                            onChange={(event) => {
                              const next = {
                                ...dstChoices,
                                [key]: event.target.value,
                              };
                              setDstChoices(next);
                              void runPreview(next);
                            }}
                          >
                            <NativeSelectOption value="" disabled>
                              {t("m03ScheduleDstChoice")}
                            </NativeSelectOption>
                            {(row.dst === "GAP"
                              ? ["SHIFT_FORWARD", "SKIP"]
                              : ["EARLIER", "LATER", "SKIP"]
                            ).map((choice) => (
                              <NativeSelectOption key={choice} value={choice}>
                                {t(`m03ScheduleDst_${choice}`)}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>
          ) : null}
        </div>
        <DialogFooter className="m-0 shrink-0 flex-col px-4 py-3 sm:flex-wrap sm:items-center sm:px-5">
          {footerHint ? (
            <p className="text-xs text-muted-foreground sm:max-w-64">
              {footerHint}
            </p>
          ) : null}
          <div className="grid grid-cols-2 gap-2 max-sm:[&>button]:h-auto max-sm:[&>button]:min-h-11 max-sm:[&>button]:min-w-0 max-sm:[&>button]:py-2 max-sm:[&>button]:leading-tight max-sm:[&>button]:whitespace-normal sm:ml-auto sm:flex sm:flex-wrap sm:justify-end">
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("actionCancel")}
            </DialogClose>
            <Button
              type="button"
              variant={preview ? "outline" : "default"}
              disabled={!rule || busy}
              onClick={() => void runPreview()}
            >
              <Eye aria-hidden />
              {t("m03SchedulePreview")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!preview || blocked || busy}
              onClick={() => void create(false)}
            >
              {t("m03ScheduleCreateDrafts")}
            </Button>
            <Button
              type="button"
              disabled={!preview || blocked || busy}
              onClick={() => void create(true)}
            >
              <CalendarPlus aria-hidden />
              {t("m03ScheduleCreateAndPublish")}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function LabeledInput({
  label,
  fieldClassName,
  onChange,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "onChange"> & {
  label: string;
  fieldClassName?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className={cn("grid min-w-0 gap-1.5", fieldClassName)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        {...props}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-400/15 dark:text-amber-200">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
