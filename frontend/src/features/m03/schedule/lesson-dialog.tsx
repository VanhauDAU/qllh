"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { MapPin, Video } from "lucide-react";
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
import { cn } from "@qllh/ui/lib/utils";
import { FormField, UrlInput } from "@/features/m02/classrooms/form-fields";
import { normalizeUrl, urlError } from "@/features/m02/classrooms/form-logic";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { holidayLookup, type Holiday } from "./holidays-editor";
import { LessonMeetLink } from "./lesson-meet-link";
import { LabeledInput, Warning } from "./recurrence-dialog";
import type { TeacherLesson } from "./schedule-parts";

type Mode =
  | {
      type: "create";
      kind: "EXTRA" | "MAKEUP" | "REGULAR";
      makeupFor?: TeacherLesson;
    }
  | { type: "edit"; lesson: TeacherLesson };

type Impact = {
  dryRun: true;
  lessons: Array<{ id: string; code: string }>;
  skippedExceptions: number;
  affectedAbsences: number;
  impact: { programReleasesDueNow?: number };
};

/** Phút giữa hai giờ "HH:MM" (qua nửa đêm thì cộng 24 giờ). */
function minutesBetween(start: string, end: string) {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const diff = eh! * 60 + em! - (sh! * 60 + sm!);
  return diff > 0 ? diff : diff + 24 * 60;
}

/**
 * Tên ngày nghỉ (hệ thống + workspace) của ngày địa phương đang chọn; đọc
 * theo năm, cache dùng chung với trình sửa ngày nghỉ (cùng URL). Chỉ để cảnh
 * báo (Q08).
 */
function useHolidayName(localDate: string) {
  const year = /^\d{4}-\d{2}-\d{2}$/.test(localDate)
    ? localDate.slice(0, 4)
    : "";
  const holidays = useApiQuery<Holiday[]>(
    year ? `/api/m03/holidays?year=${year}` : null,
  ).data;
  const lookup = useMemo(() => holidayLookup(holidays ?? []), [holidays]);
  return year ? lookup.get(localDate) : undefined;
}

/**
 * Thêm buổi lẻ/bổ sung/bù (SCHEDULE-009–012, 033) hoặc sửa buổi theo phạm vi
 * (SCHEDULE-027–031). Sửa luôn xem trước tác động (dryRun) rồi mới ghi; lỗi
 * yêu cầu lý do (sát giờ, đã qua, sửa buổi đã dạy) hiện ô lý do.
 */
export function LessonDialog({
  classId,
  mode,
  open,
  onOpenChange,
  onSaved,
  finalFocus,
  teaching = false,
}: {
  classId: string;
  mode: Mode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  finalFocus?: () => HTMLElement | null;
  teaching?: boolean;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const idempotency = useIdempotencyKey();
  const reasonId = useId();
  const editing = mode.type === "edit" ? mode.lesson : null;
  const [localDate, setLocalDate] = useState("");
  const [startLocal, setStartLocal] = useState("19:00");
  const [duration, setDuration] = useState("90");
  const [title, setTitle] = useState("");
  const [lessonMode, setLessonMode] = useState<"ONLINE" | "IN_PERSON">(
    "ONLINE",
  );
  const [meetingUrl, setMeetingUrl] = useState("");
  const [location, setLocation] = useState("");
  const [scope, setScope] = useState<
    "THIS" | "THIS_AND_FOLLOWING" | "ALL_FUTURE"
  >("THIS");
  const [reason, setReason] = useState("");
  const [needReason, setNeedReason] = useState(false);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setNeedReason(false);
    setImpact(null);
    setScope("THIS");
    if (editing) {
      setLocalDate(editing.localOrigin.localDate);
      setStartLocal(editing.localOrigin.startLocal);
      setDuration(
        String(
          minutesBetween(
            editing.localOrigin.startLocal,
            editing.localOrigin.endLocal,
          ),
        ),
      );
      setTitle(editing.title ?? "");
      setLessonMode(editing.mode);
      setMeetingUrl(editing.meetingUrl ?? "");
      setLocation(editing.location ?? "");
    } else {
      setLocalDate("");
      setTitle("");
      if (mode.type === "create" && mode.makeupFor) {
        setStartLocal(mode.makeupFor.localOrigin.startLocal);
        setDuration(
          String(
            minutesBetween(
              mode.makeupFor.localOrigin.startLocal,
              mode.makeupFor.localOrigin.endLocal,
            ),
          ),
        );
      }
    }
  }, [open, editing, mode]);

  const holidayName = useHolidayName(localDate);
  const series = Boolean(editing?.recurrenceId);
  const dateChanged = editing && localDate !== editing.localOrigin.localDate;
  const nextUrl = normalizeUrl(meetingUrl);
  const linkError = lessonMode === "ONLINE" ? urlError(nextUrl) : null;

  function editBody(dryRun: boolean) {
    const lesson = editing!;
    const original = minutesBetween(
      lesson.localOrigin.startLocal,
      lesson.localOrigin.endLocal,
    );
    return {
      expectedVersion: lesson.version,
      scope,
      ...(dateChanged && scope === "THIS" ? { localDate } : {}),
      ...(startLocal !== lesson.localOrigin.startLocal ? { startLocal } : {}),
      ...(Number(duration) !== original
        ? { durationMin: Number(duration) }
        : {}),
      ...(title !== (lesson.title ?? "") ? { title } : {}),
      ...(lessonMode !== lesson.mode ? { mode: lessonMode } : {}),
      // Chỉ gửi trường đã đổi: gửi lại link cũ cũng bị tính là "đổi link".
      ...(lessonMode === "ONLINE" && nextUrl !== (lesson.meetingUrl ?? "")
        ? { meetingUrl: nextUrl || null }
        : {}),
      ...(lessonMode === "IN_PERSON" &&
      location.trim() !== (lesson.location ?? "")
        ? { location: location.trim() }
        : {}),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
      dryRun,
    };
  }

  function handleError(code: string) {
    if (code.endsWith("REASON_REQUIRED")) {
      setNeedReason(true);
      toast.error(errorText(code));
      return;
    }
    toast.error(errorText(code));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (linkError) return;
    setBusy(true);
    if (editing) {
      // Lần đầu: xem trước tác động; lần sau (đã có impact): ghi thật.
      const result = await apiRequest<Impact | { dryRun: false }>(
        `/api/m03/lessons/${editing.id}`,
        { method: "PATCH", body: editBody(!impact) },
      );
      setBusy(false);
      if (!result.ok) return handleError(result.code);
      if (result.data.dryRun) {
        setImpact(result.data as Impact);
        return;
      }
      toast.success(t("m03ScheduleLessonSaved"));
    } else {
      const create = mode as Extract<Mode, { type: "create" }>;
      const body = {
        kind: create.kind,
        makeupForId: create.makeupFor?.id,
        localDate,
        startLocal,
        durationMin: Number(duration),
        title: title || undefined,
        pastReason: reason.trim() || undefined,
      };
      const result = await apiRequest(`/api/m03/classes/${classId}/lessons`, {
        body,
        idempotencyKey: idempotency.keyFor({ classId, body }),
      });
      setBusy(false);
      if (!result.ok) return handleError(result.code);
      idempotency.reset();
      toast.success(t("m03ScheduleLessonCreated"));
    }
    onOpenChange(false);
    onSaved();
  }

  const heading = editing
    ? t("m03ScheduleEditLesson", { code: editing.code })
    : mode.type === "create" && mode.kind === "MAKEUP"
      ? t("m03ScheduleAddMakeup", { code: mode.makeupFor?.code ?? "" })
      : t("m03ScheduleAddLesson");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        finalFocus={finalFocus}
        closeLabel={t("modalClose")}
        className={cn(
          "max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto sm:max-w-lg",
          teaching && "motion-reduce:animate-none [&_button]:min-h-11",
        )}
      >
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader className="pr-8">
            <DialogTitle>{heading}</DialogTitle>
            <DialogDescription>
              {editing
                ? t("m03ScheduleEditHint")
                : t("m03ScheduleAddLessonHint")}
            </DialogDescription>
          </DialogHeader>
          {series ? (
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">
                {t("m03ScheduleScope")}
              </span>
              <NativeSelect
                aria-label={t("m03ScheduleScope")}
                value={scope}
                onChange={(event) => {
                  setScope(event.target.value as typeof scope);
                  setImpact(null);
                }}
              >
                <NativeSelectOption value="THIS">
                  {t("m03ScheduleScopeThis")}
                </NativeSelectOption>
                <NativeSelectOption value="THIS_AND_FOLLOWING">
                  {t("m03ScheduleScopeFollowing")}
                </NativeSelectOption>
                <NativeSelectOption value="ALL_FUTURE">
                  {t("m03ScheduleScopeAll")}
                </NativeSelectOption>
              </NativeSelect>
            </div>
          ) : null}
          <div className="grid grid-cols-2 items-start gap-x-3 gap-y-4 sm:grid-cols-3 sm:gap-x-4">
            <LabeledInput
              fieldClassName="col-span-2 sm:col-span-1"
              label={t("m03ScheduleDate")}
              type="date"
              required
              disabled={Boolean(editing && scope !== "THIS")}
              value={localDate}
              onChange={(value) => {
                setLocalDate(value);
                setImpact(null);
              }}
            />
            <LabeledInput
              label={t("m03ScheduleStartTime")}
              type="time"
              required
              value={startLocal}
              onChange={(value) => {
                setStartLocal(value);
                setImpact(null);
              }}
            />
            <LabeledInput
              label={t("m03ScheduleDuration")}
              type="number"
              inputMode="numeric"
              min={5}
              max={720}
              required
              value={duration}
              onChange={(value) => {
                setDuration(value);
                setImpact(null);
              }}
            />
          </div>
          {holidayName ? (
            <Warning>
              {t("m03ScheduleLessonOnHoliday", { name: holidayName })}
            </Warning>
          ) : null}
          <LabeledInput
            label={t("m03ScheduleTitle")}
            maxLength={120}
            value={title}
            onChange={(value) => {
              setTitle(value);
              setImpact(null);
            }}
          />
          {/* Q07: giáo án soạn ở tab Chương trình của lớp, không ở đây. */}
          {editing ? (
            <LessonPlaceFields
              mode={lessonMode}
              onModeChange={(value) => {
                setLessonMode(value);
                setImpact(null);
              }}
              meetingUrl={meetingUrl}
              onMeetingUrlChange={(value) => {
                setMeetingUrl(value);
                setImpact(null);
              }}
              linkError={linkError}
              location={location}
              onLocationChange={(value) => {
                setLocation(value);
                setImpact(null);
              }}
              meetSlot={
                <LessonMeetLink
                  lesson={editing}
                  draftUrl={nextUrl}
                  dirty={
                    localDate !== editing.localOrigin.localDate ||
                    startLocal !== editing.localOrigin.startLocal ||
                    Number(duration) !==
                      minutesBetween(
                        editing.localOrigin.startLocal,
                        editing.localOrigin.endLocal,
                      ) ||
                    title !== (editing.title ?? "") ||
                    lessonMode !== editing.mode ||
                    nextUrl !== (editing.meetingUrl ?? "") ||
                    location.trim() !== (editing.location ?? "")
                  }
                  onChanged={() => {
                    onOpenChange(false);
                    onSaved();
                  }}
                />
              }
            />
          ) : null}
          {needReason ? (
            <div className="grid gap-1.5">
              <label htmlFor={reasonId} className="text-sm font-medium">
                {t("m03ScheduleReason")}
              </label>
              <Input
                id={reasonId}
                required
                maxLength={500}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          ) : null}
          {impact ? (
            <Warning>
              {t("m03ScheduleImpact", {
                count: impact.lessons.length,
                skipped: impact.skippedExceptions,
                absences: impact.affectedAbsences,
              })}
            </Warning>
          ) : null}
          {impact?.impact.programReleasesDueNow ? (
            <Warning>
              {t("m03ScheduleProgramDueNow", {
                count: impact.impact.programReleasesDueNow,
              })}
            </Warning>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("actionCancel")}
            </DialogClose>
            <Button
              type="submit"
              disabled={busy || !localDate || Boolean(linkError)}
            >
              {teaching && busy
                ? t("formSaving")
                : editing && !impact
                  ? t("m03ScheduleReviewChanges")
                  : t("m03ScheduleSave")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Hình thức học của buổi: trực tuyến (link họp) hoặc trực tiếp (địa điểm).
 * Sửa ở đây là sửa riêng buổi (`modeOverridden`), không đổi mặc định của lớp.
 */
function LessonPlaceFields({
  mode,
  onModeChange,
  meetingUrl,
  onMeetingUrlChange,
  linkError,
  location,
  onLocationChange,
  meetSlot,
}: {
  mode: "ONLINE" | "IN_PERSON";
  onModeChange: (mode: "ONLINE" | "IN_PERSON") => void;
  meetingUrl: string;
  onMeetingUrlChange: (value: string) => void;
  linkError: ReturnType<typeof urlError>;
  location: string;
  onLocationChange: (value: string) => void;
  /** Nút tạo link Google Meet đặt dưới ô link (ẩn khi tích hợp tắt). */
  meetSlot?: React.ReactNode;
}) {
  const t = useTranslations();
  const labelId = useId();
  return (
    <div className="grid gap-3 rounded-xl border p-3">
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="grid gap-2 sm:grid-cols-[auto_1fr] sm:items-center"
      >
        <span id={labelId} className="text-sm font-medium">
          {t("m02ClassroomsMode")}
        </span>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["ONLINE", Video, t("m02ClassroomsOnline")],
              ["IN_PERSON", MapPin, t("m02ClassroomsInPerson")],
            ] as const
          ).map(([value, Icon, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => onModeChange(value)}
              className={cn(
                "flex min-h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                mode === value
                  ? "border-primary bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon aria-hidden className="size-4" />
              {label}
            </button>
          ))}
        </div>
      </div>
      {mode === "ONLINE" ? (
        <>
          <FormField
            label={t("m02ClassroomsMeetingUrlOnline")}
            hint={t("m03ScheduleLessonLinkHint")}
            error={linkError}
          >
            {(props) => (
              <UrlInput
                {...props}
                value={meetingUrl}
                valid={!linkError}
                onChange={onMeetingUrlChange}
              />
            )}
          </FormField>
          {meetSlot}
        </>
      ) : (
        <FormField
          label={t("m02ClassroomsLocation")}
          hint={t("m03ScheduleLessonLinkHint")}
          counter={{ value: location.trim().length, max: 300 }}
        >
          {(props) => (
            <Input
              {...props}
              maxLength={300}
              autoComplete="street-address"
              value={location}
              onChange={(event) => onLocationChange(event.target.value)}
            />
          )}
        </FormField>
      )}
    </div>
  );
}

export type LessonDialogMode = Mode;
