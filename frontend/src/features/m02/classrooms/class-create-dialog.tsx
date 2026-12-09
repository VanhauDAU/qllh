"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  MapPin,
  Pencil,
  Plus,
  CalendarRange,
  Sparkles,
  Video,
} from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { FormField, MoneyInput, UrlInput } from "./form-fields";
import {
  normalizeUrl,
  urlHost,
  validateClassDraft,
  type ClassDraft,
} from "./form-logic";
import {
  ScheduleFields,
  ScheduleSummary,
  withPlannedEnd,
} from "./schedule-fields";

type CourseOption = { id: string; name: string; status: string };
type Field = keyof ClassDraft;

export const DEFAULT_CLASS_TIMEZONE = "Asia/Ho_Chi_Minh";

const empty: ClassDraft = {
  name: "",
  description: "",
  capacity: "20",
  baseFee: "0",
  mode: "ONLINE",
  location: "",
  meetingUrl: "",
  expectedStart: "",
  expectedEnd: "",
  sessions: "",
  weekdays: [],
  startTime: "",
  endTime: "",
  timezone: DEFAULT_CLASS_TIMEZONE,
  autoEnd: true,
};

const STEPS = [
  { label: "m02ClassroomsStepBasics", fields: ["name", "description"] },
  {
    label: "m02ClassroomsStepDelivery",
    fields: ["meetingUrl", "location", "capacity", "baseFee"],
  },
  {
    label: "m02ClassroomsStepSchedule",
    fields: [
      "weekdays",
      "startTime",
      "endTime",
      "timezone",
      "expectedStart",
      "expectedEnd",
      "sessions",
    ],
  },
  { label: "m02ClassroomsStepReview", fields: [] },
] as const satisfies readonly { label: string; fields: readonly Field[] }[];
const LAST = STEPS.length - 1;

export function ClassCreateDialog({
  open,
  onOpenChange,
  courses,
  defaultCourseId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courses: CourseOption[];
  defaultCourseId?: string;
  onCreated: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const format = useFormatter();
  const active = courses.filter((course) => course.status === "ACTIVE");
  const [courseId, setCourseId] = useState(
    active.some((course) => course.id === defaultCourseId)
      ? defaultCourseId!
      : (active[0]?.id ?? ""),
  );
  const [draft, setDraft] = useState<ClassDraft>(empty);
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [showDescription, setShowDescription] = useState(false);
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // Q10 (M03): nút "Lưu và tạo lịch học" gửi form với cờ này.
  const withScheduleRef = useRef(false);

  const effective = withPlannedEnd(draft);
  const errors = validateClassDraft(effective);
  const stepHasErrors = (index: number) =>
    (STEPS[index]?.fields as readonly Field[]).some((field) => errors[field]);
  const show = (field: Field) =>
    touched.has(field) ||
    STEPS.some(
      (item, index) =>
        checked.has(index) && (item.fields as readonly Field[]).includes(field),
    );
  const patch = (values: Partial<ClassDraft>, field: Field) => {
    setDraft((current) => ({ ...current, ...values }));
    setTouched((current) => new Set(current).add(field));
  };

  // Chuyển bước thì đưa con trỏ vào ô đầu tiên của bước mới.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const body = bodyRef.current;
      body?.scrollTo({ top: 0 });
      body
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], input:not([type=hidden]), textarea, select, button[role=radio]',
        )
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  function goTo(target: number) {
    if (target <= step) {
      setStep(target);
      return;
    }
    // Đi tới phải qua kiểm tra từng bước đứng trước.
    for (let index = step; index < target; index += 1) {
      setChecked((current) => new Set(current).add(index));
      if (stepHasErrors(index)) {
        setStep(index);
        toast.error(t("m02ClassroomsFixErrors"));
        requestAnimationFrame(() =>
          bodyRef.current
            ?.querySelector<HTMLElement>('[aria-invalid="true"]')
            ?.focus(),
        );
        return;
      }
    }
    setStep(target);
    setReached((current) => Math.max(current, target));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < LAST) {
      goTo(step + 1);
      return;
    }
    const invalid = STEPS.findIndex((_, index) => stepHasErrors(index));
    if (invalid >= 0) {
      setChecked(new Set(STEPS.map((_, index) => index)));
      setStep(invalid);
      toast.error(t("m02ClassroomsFixErrors"));
      return;
    }
    setSaving(true);
    const hasTime = Boolean(effective.startTime && effective.endTime);
    const withSchedule = withScheduleRef.current;
    withScheduleRef.current = false;
    const result = await apiRequest<{ id: string }>("/api/m02/classes", {
      method: "POST",
      body: {
        courseId,
        name: effective.name.trim(),
        description: effective.description,
        capacity: Number(effective.capacity),
        mode: effective.mode,
        location: effective.mode === "IN_PERSON" ? effective.location : "",
        meetingUrl:
          effective.mode === "ONLINE" && effective.meetingUrl
            ? normalizeUrl(effective.meetingUrl)
            : null,
        expectedStart: effective.expectedStart || null,
        expectedEnd: effective.expectedEnd || null,
        baseFee: effective.baseFee || "0",
        timezone: effective.timezone,
        plannedWeekdays: effective.weekdays,
        plannedStartTime: hasTime ? effective.startTime : null,
        plannedEndTime: hasTime ? effective.endTime : null,
        plannedSessions: effective.sessions ? Number(effective.sessions) : null,
      },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsClassSaved"));
    onOpenChange(false);
    onCreated();
    if (withSchedule) await createPlannedLessons(result.data.id);
  }

  /**
   * Q10: sinh buổi nháp từ lịch dự kiến. Lớp đã tạo xong; lỗi DST/giới hạn
   * không chặn mà đưa giáo viên tới tab Lịch học để xử lý.
   */
  async function createPlannedLessons(classId: string) {
    const result = await apiRequest<
      | { status: "CREATED"; created: number }
      | { status: "NEEDS_REVIEW"; reason: string }
    >(`/api/m03/classes/${classId}/schedule/from-plan`, { body: {} });
    if (result.ok && result.data.status === "CREATED") {
      toast.success(
        t("m03SchedulePlanCreated", { count: result.data.created }),
      );
      return;
    }
    toast.warning(t("m03SchedulePlanNeedsReview"));
    router.push(`/giaovien/lop-hoc/${classId}?tab=lich-hoc`);
  }

  const planComplete = Boolean(
    effective.weekdays.length &&
    effective.startTime &&
    effective.endTime &&
    effective.expectedStart &&
    (effective.sessions || effective.expectedEnd),
  );

  const course = active.find((item) => item.id === courseId);
  const fee =
    !draft.baseFee || draft.baseFee === "0"
      ? t("m02ClassroomsFree")
      : format.number(Number(draft.baseFee), {
          style: "currency",
          currency: "VND",
          maximumFractionDigits: 0,
        });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t("modalClose")}
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <form
          noValidate
          onSubmit={submit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogHeader className="gap-3 border-b px-5 pt-5 pb-4">
            <div>
              <DialogTitle>{t("m02ClassroomsClassCreate")}</DialogTitle>
              <DialogDescription>
                {t("m02ClassroomsStepOf", {
                  current: step + 1,
                  total: STEPS.length,
                })}
                {" · "}
                {t(STEPS[step]!.label)}
              </DialogDescription>
            </div>
            <Stepper
              step={step}
              reached={reached}
              invalid={(index) => checked.has(index) && stepHasErrors(index)}
              onSelect={goTo}
            />
          </DialogHeader>

          <div
            ref={bodyRef}
            className="min-h-0 flex-1 overflow-y-auto px-5 py-5"
          >
            {step === 0 && (
              <div className="grid gap-4">
                <FormField label={t("m02ClassroomsCourse")}>
                  {(props) => (
                    <NativeSelect
                      {...props}
                      className="w-full"
                      value={courseId}
                      onChange={(event) => setCourseId(event.target.value)}
                    >
                      {active.map((item) => (
                        <NativeSelectOption key={item.id} value={item.id}>
                          {item.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </FormField>
                <FormField
                  label={t("m02ClassroomsClassName")}
                  error={errors.name}
                  show={show("name")}
                  counter={{
                    value: draft.name.trim().length,
                    max: M02_LIMITS.nameMax,
                  }}
                >
                  {(props) => (
                    <Input
                      {...props}
                      placeholder={t("m02ClassroomsClassNamePlaceholder")}
                      value={draft.name}
                      onChange={(event) =>
                        patch({ name: event.target.value }, "name")
                      }
                    />
                  )}
                </FormField>
                {showDescription || draft.description ? (
                  <FormField
                    label={t("m02ClassroomsDescription")}
                    error={errors.description}
                    show={show("description")}
                    counter={{
                      value: draft.description.trim().length,
                      max: M02_LIMITS.descriptionMax,
                    }}
                  >
                    {(props) => (
                      <Textarea
                        {...props}
                        rows={3}
                        value={draft.description}
                        onChange={(event) =>
                          patch(
                            { description: event.target.value },
                            "description",
                          )
                        }
                      />
                    )}
                  </FormField>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="justify-self-start text-muted-foreground"
                    onClick={() => setShowDescription(true)}
                  >
                    <Plus aria-hidden />
                    {t("m02ClassroomsAddDescription")}
                  </Button>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  className="sm:col-span-2"
                  label={t("m02ClassroomsMode")}
                >
                  {(props, labelId) => (
                    <div
                      id={props.id}
                      role="radiogroup"
                      aria-labelledby={labelId}
                      className="grid grid-cols-2 gap-2"
                    >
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
                          aria-checked={draft.mode === value}
                          onClick={() => patch({ mode: value }, "mode")}
                          className={cn(
                            "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            draft.mode === value
                              ? "border-primary bg-primary/10 text-primary"
                              : "text-muted-foreground hover:bg-muted hover:text-foreground",
                          )}
                        >
                          <Icon aria-hidden className="size-4" />
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </FormField>
                {draft.mode === "ONLINE" ? (
                  <FormField
                    className="sm:col-span-2"
                    label={t("m02ClassroomsMeetingUrl")}
                    error={errors.meetingUrl}
                    show={show("meetingUrl")}
                  >
                    {(props) => (
                      <UrlInput
                        {...props}
                        value={draft.meetingUrl}
                        valid={!errors.meetingUrl}
                        onChange={(value) =>
                          patch({ meetingUrl: value }, "meetingUrl")
                        }
                      />
                    )}
                  </FormField>
                ) : (
                  <FormField
                    className="sm:col-span-2"
                    label={t("m02ClassroomsLocation")}
                    error={errors.location}
                    show={show("location")}
                    counter={{
                      value: draft.location.trim().length,
                      max: M02_LIMITS.locationMax,
                    }}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        autoComplete="street-address"
                        value={draft.location}
                        onChange={(event) =>
                          patch({ location: event.target.value }, "location")
                        }
                      />
                    )}
                  </FormField>
                )}
                <FormField
                  label={t("m02ClassroomsCapacity")}
                  error={errors.capacity}
                  show={show("capacity")}
                >
                  {(props) => (
                    <Input
                      {...props}
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={100}
                      value={draft.capacity}
                      onChange={(event) =>
                        patch(
                          { capacity: event.target.value.replace(/\D/g, "") },
                          "capacity",
                        )
                      }
                    />
                  )}
                </FormField>
                <FormField
                  label={t("m02ClassroomsFee")}
                  hint={t("m02ClassroomsFeeHint")}
                  error={errors.baseFee}
                  show={show("baseFee")}
                >
                  {(props) => (
                    <MoneyInput
                      {...props}
                      value={draft.baseFee}
                      onChange={(value) => patch({ baseFee: value }, "baseFee")}
                    />
                  )}
                </FormField>
              </div>
            )}

            {step === 2 && (
              <ScheduleFields
                value={draft}
                errors={errors}
                show={show}
                onChange={(values, field) => patch(values, field)}
              />
            )}

            {step === 3 && (
              <div className="grid gap-3">
                <p className="text-sm text-muted-foreground">
                  {t("m02ClassroomsReviewHint")}
                </p>
                <ReviewCard
                  title={t("m02ClassroomsStepBasics")}
                  onEdit={() => setStep(0)}
                >
                  <dl className="grid gap-1.5 text-sm">
                    <ReviewRow label={t("m02ClassroomsCourse")}>
                      {course?.name}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsClassName")}>
                      {draft.name.trim()}
                    </ReviewRow>
                    {draft.description.trim() && (
                      <ReviewRow label={t("m02ClassroomsDescription")}>
                        <span className="line-clamp-3 whitespace-pre-line">
                          {draft.description.trim()}
                        </span>
                      </ReviewRow>
                    )}
                  </dl>
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsStepDelivery")}
                  onEdit={() => setStep(1)}
                >
                  <dl className="grid gap-1.5 text-sm">
                    <ReviewRow label={t("m02ClassroomsMode")}>
                      {draft.mode === "ONLINE"
                        ? t("m02ClassroomsOnline")
                        : t("m02ClassroomsInPerson")}
                      {draft.mode === "ONLINE" && draft.meetingUrl
                        ? ` · ${urlHost(normalizeUrl(draft.meetingUrl))}`
                        : draft.location.trim()
                          ? ` · ${draft.location.trim()}`
                          : ""}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsCapacity")}>
                      {draft.capacity}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsFee")}>{fee}</ReviewRow>
                  </dl>
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsStepSchedule")}
                  onEdit={() => setStep(2)}
                >
                  <ScheduleSummary value={draft} bare />
                </ReviewCard>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t bg-muted/40 px-5 py-3">
            {step === 0 ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                onClick={() => onOpenChange(false)}
              >
                {t("m02ClassroomsCancel")}
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11"
                onClick={() => setStep(step - 1)}
              >
                <ArrowLeft aria-hidden />
                {t("m02ClassroomsStepBack")}
              </Button>
            )}
            {step < LAST ? (
              <Button
                type="submit"
                className="min-h-11 hover:bg-[var(--primary-hover)]"
                disabled={!courseId}
              >
                {t("m02ClassroomsStepNext")}
                <ArrowRight aria-hidden />
              </Button>
            ) : (
              <div className="flex flex-wrap justify-end gap-2">
                {planComplete ? (
                  <Button
                    type="submit"
                    variant="outline"
                    className="min-h-11"
                    disabled={saving || !courseId}
                    onClick={() => {
                      withScheduleRef.current = true;
                    }}
                  >
                    <CalendarRange aria-hidden />
                    {t("m03ScheduleSaveAndPlan")}
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  className="min-h-11 hover:bg-[var(--primary-hover)]"
                  disabled={saving || !courseId}
                >
                  <Sparkles aria-hidden />
                  {t("m02ClassroomsCreateClassSubmit")}
                </Button>
              </div>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Stepper({
  step,
  reached,
  invalid,
  onSelect,
}: {
  step: number;
  reached: number;
  invalid: (index: number) => boolean;
  onSelect: (index: number) => void;
}) {
  const t = useTranslations();
  return (
    <ol className="grid grid-cols-4 gap-1.5">
      {STEPS.map((item, index) => {
        const done = index < step || (index <= reached && index !== step);
        const error = invalid(index) && index !== step;
        return (
          <li key={item.label}>
            <button
              type="button"
              aria-current={index === step ? "step" : undefined}
              disabled={index > reached + 1}
              onClick={() => onSelect(index)}
              className="group grid w-full gap-1.5 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed"
            >
              <span
                className={cn(
                  "h-1 rounded-full transition-colors",
                  index <= Math.max(step, reached) ? "bg-primary" : "bg-muted",
                  error && "bg-destructive",
                )}
              />
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <span
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-full border text-[11px] tabular-nums",
                    index === step &&
                      "border-primary bg-primary text-primary-foreground",
                    done && !error && "border-primary text-primary",
                    error && "border-destructive text-destructive",
                    index > step && !done && "text-muted-foreground",
                  )}
                >
                  {done && !error ? (
                    <Check aria-hidden className="size-3" />
                  ) : (
                    index + 1
                  )}
                </span>
                <span
                  className={cn(
                    "truncate",
                    index === step
                      ? "text-foreground"
                      : "text-muted-foreground",
                    index !== step && "max-sm:sr-only",
                  )}
                >
                  {t(item.label)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function ReviewCard({
  title,
  onEdit,
  children,
}: {
  title: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <section className="rounded-xl border p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`${t("m02ClassroomsReviewEdit")} ${title}`}
          onClick={onEdit}
        >
          <Pencil aria-hidden />
          {t("m02ClassroomsReviewEdit")}
        </Button>
      </div>
      {children}
    </section>
  );
}

function ReviewRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 font-medium break-words">{children}</dd>
    </div>
  );
}
