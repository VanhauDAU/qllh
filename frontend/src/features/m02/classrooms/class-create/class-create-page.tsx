"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePlus2,
  Info,
  Pencil,
  Plus,
  Rocket,
  TriangleAlert,
} from "lucide-react";
import {
  checkFeePolicy,
  defaultFeePolicy,
  M02_LIMITS,
  resolveFeeChoice,
  type FeePolicy,
} from "@qllh/domain/client";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import type { ExistingStudent } from "@/features/m02/admissions/teacher/existing-students";
import {
  EMPTY_POLICY_DRAFT,
  feePolicyFromDraft,
  policyDraftFrom,
} from "@/features/m02/tuition/draft";
import { feeChoiceText, policyRows } from "@/features/m02/tuition/summary";
import { TuitionFields } from "@/features/m02/tuition/tuition-fields";
import type { ClassDetail } from "../class-detail/types";
import { FormField, NumberInput } from "../form-fields";
import {
  computedEnd,
  endTimeOf,
  feePayload,
  normalizeUrl,
  parseDuration,
  scheduleDraftFrom,
  scheduleMissing,
  schedulePayload,
  urlHost,
  validateClassDraft,
  type ClassDraft,
} from "../form-logic";
import { ScheduleFields, weekdayNames } from "../schedule-fields";
import { MeetAfterSaveHint } from "@/features/integrations/meet-link-button";
import { forgetCurrentPage } from "@/features/portals/shared/back-navigation";
import { StudentsStep, type PickedStudent } from "./students-step";

type CourseOption = { id: string; name: string; status: string };
type ClassOption = { id: string; code: string; name: string };
type Field = keyof ClassDraft;
type Source = "NEW" | "CLONE";

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

/** Hôm nay theo giờ máy người dùng, dạng "YYYY-MM-DD". */
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function emptyDraft(): ClassDraft {
  return {
    name: "",
    description: "",
    capacity: "20",
    baseFee: "0",
    feeUnit: "COURSE",
    feePolicy: EMPTY_POLICY_DRAFT,
    mode: "ONLINE",
    location: "",
    meetingUrl: "",
    expectedStart: today(),
    sessions: "",
    weekdays: [],
    startTime: "",
    duration: "",
    perDayTimes: false,
    dayTimes: {},
    timezone: DEFAULT_TIMEZONE,
  };
}

const STEPS = [
  { id: "source", fields: [] },
  { id: "basics", fields: ["name", "description"] },
  {
    id: "schedule",
    fields: [
      "weekdays",
      "startTime",
      "duration",
      "expectedStart",
      "sessions",
      "timezone",
      "meetingUrl",
      "location",
    ],
  },
  { id: "fee", fields: ["baseFee", "feePolicy", "capacity"] },
  { id: "students", fields: [] },
  { id: "review", fields: [] },
] as const satisfies readonly { id: string; fields: readonly Field[] }[];
type StepId = (typeof STEPS)[number]["id"];
const LAST = STEPS.length - 1;
const indexOf = (id: StepId) => STEPS.findIndex((item) => item.id === id);

/**
 * Trang tạo lớp (wizard theo mẫu, cột bước bên trái): Nguồn → Thông tin chung
 * → Lịch học → Học phí → Học viên → Xem lại. "Tạo và mở lớp" tạo lớp, kích
 * hoạt, sinh buổi học từ lịch (lớp liên tục: 8 tuần tới, job M03 tự thêm) và
 * ghi danh học viên đã chọn kèm cách đóng phí của từng người.
 */
export function ClassCreatePage({
  initialCourseId,
}: {
  initialCourseId: string;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const feeText = useFeeText();
  const router = useRouter();
  const bodyRef = useRef<HTMLDivElement>(null);

  const [initial] = useState(emptyDraft);
  const [chosenCourseId, setCourseId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ClassDraft>(initial);
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [showDescription, setShowDescription] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const [source, setSource] = useState<Source>("NEW");
  const [cloneId, setCloneId] = useState("");
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

  const [picked, setPicked] = useState<PickedStudent[]>([]);

  // Khóa học đang hoạt động (cache chung với trang Lớp học nên thường hiện
  // ngay); chọn sẵn khóa trong URL nếu hợp lệ. Lỗi coi như chưa có khóa.
  const coursesQuery = useApiQuery<{ items: CourseOption[] }>(
    "/api/m02/courses?limit=100",
  );
  const courses = coursesQuery.data
    ? coursesQuery.data.items.filter((item) => item.status === "ACTIVE")
    : coursesQuery.isError
      ? []
      : null;
  const courseId =
    chosenCourseId ??
    (courses?.some((item) => item.id === initialCourseId)
      ? initialCourseId
      : (courses?.[0]?.id ?? ""));

  // Danh sách lớp để nhân bản: chỉ tải khi chọn "Nhân bản lớp".
  const classesQuery = useApiQuery<{ items: ClassOption[] }>(
    "/api/m02/classes?limit=100&sort=updatedAt",
    { enabled: source === "CLONE" },
  );
  const classes =
    classesQuery.data?.items ?? (classesQuery.isError ? [] : null);

  // Học viên có sẵn: tải khi tới bước Học viên.
  const studentsStep = indexOf("students");
  const studentsQuery = useApiQuery<ExistingStudent[]>(
    "/api/m02/students/addable",
    { enabled: reached >= studentsStep },
  );
  const students = studentsQuery.data ?? (studentsQuery.isError ? [] : null);

  const errors = validateClassDraft(draft);
  const capacity = Number(draft.capacity) || 0;
  const overCapacity = picked.length > capacity;
  const missing = scheduleMissing(draft);
  // Chính sách đã chuẩn hóa (cho lựa chọn của học viên và thẻ Xem lại).
  const policy: FeePolicy = useMemo(
    () =>
      checkFeePolicy(feePolicyFromDraft(draft.feeUnit, draft.feePolicy))
        .value ?? defaultFeePolicy(draft.feeUnit),
    [draft.feeUnit, draft.feePolicy],
  );
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(initial) || picked.length > 0;

  // Cảnh báo khi rời trang mà chưa lưu.
  useEffect(() => {
    if (!dirty || done) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, done]);

  // Chuyển bước thì cuộn lên đầu và đưa con trỏ vào ô đầu tiên.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      bodyRef.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], input:not([type=hidden]):not([type=checkbox]):not([disabled]), textarea, select, button[role=radio]',
        )
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  const stepHasErrors = (index: number) => {
    const item = STEPS[index]!;
    if (item.id === "basics" && !courseId) return true;
    if (item.id === "schedule" && errors.dayTimeErrors) return true;
    if (item.id === "students" && overCapacity) return true;
    return (item.fields as readonly Field[]).some((field) => errors[field]);
  };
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

  function focusError() {
    requestAnimationFrame(() =>
      bodyRef.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus(),
    );
  }

  function goTo(target: number) {
    if (target <= step) {
      setStep(target);
      return;
    }
    for (let index = step; index < target; index += 1) {
      setChecked((current) => new Set(current).add(index));
      if (stepHasErrors(index)) {
        setStep(index);
        toast.error(t("m02ClassroomsFixErrors"));
        focusError();
        return;
      }
    }
    setStep(target);
    setReached((current) => Math.max(current, target));
  }

  /** Kiểm tra mọi bước trước khi lưu; có lỗi thì nhảy tới bước đầu tiên lỗi. */
  function validateAll() {
    const invalid = STEPS.findIndex((_, index) => stepHasErrors(index));
    if (invalid < 0) return true;
    setChecked(new Set(STEPS.map((_, index) => index)));
    setStep(invalid);
    setReached((current) => Math.max(current, invalid));
    toast.error(t("m02ClassroomsFixErrors"));
    focusError();
    return false;
  }

  async function copyFrom(classId: string) {
    setCloneId(classId);
    if (!classId) return;
    const result = await apiRequest<ClassDetail>(
      `/api/m02/classes/${encodeURIComponent(classId)}`,
    );
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    const from = result.data;
    // Link học, ngày bắt đầu và học viên không chép (giống nhân bản lớp, CLASS-021).
    const schedule = scheduleDraftFrom({
      plannedWeekdays: from.plannedWeekdays,
      plannedStartTime: from.plannedStartTime,
      plannedEndTime: from.plannedEndTime,
      plannedDayTimes: from.plannedDayTimes,
      plannedSessions: from.plannedSessions,
      timezone: from.timezone,
    });
    setDraft({
      ...emptyDraft(),
      ...schedule,
      expectedStart: today(),
      name: t("m02ClassroomsCopyName", { name: from.name }).slice(
        0,
        M02_LIMITS.nameMax,
      ),
      description: from.description ?? "",
      capacity: String(from.capacity),
      baseFee: from.baseFee,
      feeUnit: from.feeUnit,
      feePolicy: policyDraftFrom(from.feePolicy),
      mode: from.mode,
      location: from.location ?? "",
    });
    if (from.description) setShowDescription(true);
    if (courses?.some((item) => item.id === from.course.id))
      setCourseId(from.course.id);
    setCopiedFrom(`${from.code} · ${from.name}`);
  }

  /** Rời trang tạo lớp: trang này không còn là "trang trước" của trang lớp. */
  function leave(href: string) {
    forgetCurrentPage();
    router.replace(href);
  }

  async function createAndOpen() {
    if (saving || missing.length || !validateAll()) return;
    setSaving(true);
    const created = await apiRequest<{ id: string; version: number }>(
      "/api/m02/classes",
      {
        method: "POST",
        body: {
          courseId,
          name: draft.name.trim(),
          description: draft.description,
          capacity: Number(draft.capacity),
          mode: draft.mode,
          location: draft.mode === "IN_PERSON" ? draft.location : "",
          meetingUrl:
            draft.mode === "ONLINE" && draft.meetingUrl
              ? normalizeUrl(draft.meetingUrl)
              : null,
          ...feePayload(draft),
          ...schedulePayload(draft),
        },
      },
    );
    if (!created.ok) {
      setSaving(false);
      toast.error(errorText(created.code));
      return;
    }
    const classId = created.data.id;
    const detailHref = `/giaovien/lop-hoc/${classId}`;
    setDone(true);
    const opened = await apiRequest(
      `/api/m02/classes/${encodeURIComponent(classId)}/activate`,
      { body: { expectedVersion: created.data.version } },
    );
    if (!opened.ok) {
      // Lớp đã tạo (Nháp): báo lý do và đưa tới trang lớp để xử lý tiếp.
      toast.error(
        t("m02ClassroomsOpenFailed", { reason: errorText(opened.code) }),
      );
      leave(detailHref);
      return;
    }
    toast.success(t("m02ClassroomsOpened"));

    let target = detailHref;
    const plan = await apiRequest<
      | { status: "CREATED"; created: number }
      | { status: "NEEDS_REVIEW"; reason: string }
    >(`/api/m03/classes/${encodeURIComponent(classId)}/schedule/from-plan`, {
      body: {},
    });
    if (plan.ok && plan.data.status === "CREATED")
      toast.success(t("m03SchedulePlanCreated", { count: plan.data.created }));
    else {
      toast.warning(t("m03SchedulePlanNeedsReview"));
      target = `${detailHref}?tab=lich-hoc`;
    }

    if (picked.length) {
      // Ghi danh theo nhóm cùng cách đóng phí (API nhận một lựa chọn mỗi lần).
      const groups = new Map<string, { choice: unknown; ids: string[] }>();
      for (const row of picked) {
        const choice = resolveFeeChoice(policy, row.choice) ?? null;
        const key = JSON.stringify(choice);
        const group = groups.get(key) ?? { choice, ids: [] };
        group.ids.push(row.student.id);
        groups.set(key, group);
      }
      let ok = 0;
      for (const group of groups.values()) {
        const added = await apiRequest<{
          results: { studentId: string; outcome: string }[];
        }>(`/api/m02/classes/${encodeURIComponent(classId)}/members`, {
          body: { studentIds: group.ids, feeChoice: group.choice },
        });
        if (added.ok)
          ok += added.data.results.filter(
            (row) => row.outcome === "ADDED",
          ).length;
      }
      if (ok) toast.success(t("m02ClassroomsStudentsAdded", { count: ok }));
      if (ok < picked.length) {
        toast.warning(
          t("m02ClassroomsStudentsAddFailed", { count: picked.length - ok }),
        );
        target = `${detailHref}?tab=hoc-vien`;
      }
    }
    leave(target);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < LAST) goTo(step + 1);
    else void createAndOpen();
  }

  const course = courses?.find((item) => item.id === courseId);
  const current = STEPS[step]!.id;
  const title = draft.name.trim() || t("m02ClassroomsUntitled");
  const progress = ((step + 1) / STEPS.length) * 100;

  if (courses === null)
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-4" aria-busy>
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-[28rem] rounded-2xl" />
      </div>
    );
  if (!courses.length)
    return (
      <div className="mx-auto grid w-full max-w-5xl gap-4">
        <BackButton
          fallbackHref="/giaovien/lop-hoc"
          fallbackLabel={t("navClasses")}
        />
        <div className="rounded-2xl border bg-card">
          <EmptyState title={t("m02ClassroomsNoCourses")} mascot="empty" />
          <div className="flex justify-center pb-8">
            <Link href="/giaovien/khoa-hoc" className={buttonVariants()}>
              {t("navCourses")}
            </Link>
          </div>
        </div>
      </div>
    );

  const notSet = t("m02ClassroomsNotSet");
  const longDate = (date: string) =>
    new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  const end = computedEnd(draft);
  const minutes = parseDuration(draft.duration);
  const endTime =
    draft.startTime && minutes ? endTimeOf(draft.startTime, minutes) : null;

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <BackButton
        fallbackHref="/giaovien/lop-hoc"
        fallbackLabel={t("navClasses")}
      />
      <form
        noValidate
        onSubmit={submit}
        // overflow-clip (không phải overflow-hidden) để thanh thao tác sticky bám
        // theo khung nhìn, form dài vẫn luôn thấy nút Quay lại/Tiếp tục.
        className="grid overflow-clip rounded-2xl border bg-card shadow-xs md:grid-cols-[15rem_minmax(0,1fr)]"
      >
        <aside className="flex flex-col gap-4 border-b bg-muted/40 p-5 md:border-r md:border-b-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {t("m02ClassroomsNewClass")}
            </p>
            <h1
              className={cn(
                "mt-1 truncate text-lg font-semibold",
                draft.name.trim() ? "text-primary" : "text-muted-foreground",
              )}
              title={title}
            >
              {title}
            </h1>
          </div>
          <ol className="hidden gap-1 md:grid">
            {STEPS.map((item, index) => {
              const passed =
                index < step || (index <= reached && index !== step);
              const error = checked.has(index) && stepHasErrors(index);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={index === step ? "step" : undefined}
                    disabled={index > reached + 1}
                    onClick={() => goTo(index)}
                    className={cn(
                      "flex min-h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
                      index === step
                        ? "bg-card font-semibold text-foreground shadow-xs"
                        : "text-muted-foreground hover:bg-card/70 hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-full text-[11px] tabular-nums",
                        index === step && "bg-primary text-primary-foreground",
                        passed &&
                          !error &&
                          index !== step &&
                          "bg-primary/15 text-primary",
                        error && "bg-destructive/15 text-destructive",
                      )}
                    >
                      {passed && !error && index !== step ? (
                        <Check aria-hidden className="size-3" />
                      ) : error && index !== step ? (
                        <TriangleAlert aria-hidden className="size-3" />
                      ) : (
                        index + 1
                      )}
                    </span>
                    {t(`m02ClassroomsWizard_${item.id}`)}
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="grid gap-1.5 md:mt-auto">
            <div
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={STEPS.length}
              aria-valuenow={step + 1}
              aria-label={t("m02ClassroomsStepOf", {
                current: step + 1,
                total: STEPS.length,
              })}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t("m02ClassroomsStepOf", {
                current: step + 1,
                total: STEPS.length,
              })}
              <span className="md:hidden">
                {" · "}
                {t(`m02ClassroomsWizard_${current}`)}
              </span>
            </p>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <div
            ref={bodyRef}
            className="grid flex-1 content-start gap-5 p-5 sm:p-6"
          >
            <header className="grid gap-1">
              <h2 className="text-xl font-semibold">
                {t(`m02ClassroomsWizardTitle_${current}`)}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t(`m02ClassroomsWizardHint_${current}`)}
              </p>
            </header>

            {current === "source" && (
              <div className="grid gap-4">
                <div
                  role="radiogroup"
                  aria-label={t("m02ClassroomsWizard_source")}
                  className="grid gap-3 sm:grid-cols-2"
                >
                  {(
                    [
                      ["NEW", FilePlus2, "m02ClassroomsSourceNew"],
                      ["CLONE", Copy, "m02ClassroomsSourceClone"],
                    ] as const
                  ).map(([value, Icon, label]) => {
                    const selected = source === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setSource(value);
                          if (value === "NEW" && copiedFrom) {
                            setDraft(emptyDraft());
                            setCloneId("");
                            setCopiedFrom(null);
                          }
                        }}
                        className={cn(
                          "grid min-h-24 content-start gap-2 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                          selected
                            ? "border-primary bg-primary/5 ring-1 ring-primary"
                            : "hover:bg-muted/60",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 place-items-center rounded-lg",
                            selected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          <Icon aria-hidden className="size-4" />
                        </span>
                        <span className="text-sm font-semibold">
                          {t(label)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {t(`${label}Hint`)}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {source === "CLONE" &&
                  (classes === null ? (
                    <Skeleton className="h-16 rounded-xl" />
                  ) : classes.length ? (
                    <FormField label={t("m02ClassroomsSourcePick")}>
                      {(props) => (
                        <NativeSelect
                          {...props}
                          className="w-full"
                          value={cloneId}
                          onChange={(event) =>
                            void copyFrom(event.target.value)
                          }
                        >
                          <NativeSelectOption value="">—</NativeSelectOption>
                          {classes.map((item) => (
                            <NativeSelectOption key={item.id} value={item.id}>
                              {item.code} · {item.name}
                            </NativeSelectOption>
                          ))}
                        </NativeSelect>
                      )}
                    </FormField>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsSourceNoClasses")}
                    </p>
                  ))}
                {copiedFrom && (
                  <Note tone="info">
                    {t("m02ClassroomsSourceCopied", { name: copiedFrom })}
                  </Note>
                )}
              </div>
            )}

            {current === "basics" && (
              <div className="grid gap-4">
                <FormField
                  label={
                    <>
                      {t("m02ClassroomsClassName")}{" "}
                      <span aria-hidden className="text-destructive">
                        *
                      </span>
                    </>
                  }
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
                      required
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
                        rows={4}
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
                <FormField label={t("m02ClassroomsCourse")}>
                  {(props) => (
                    <NativeSelect
                      {...props}
                      className="w-full"
                      value={courseId}
                      onChange={(event) => setCourseId(event.target.value)}
                    >
                      {courses.map((item) => (
                        <NativeSelectOption key={item.id} value={item.id}>
                          {item.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  )}
                </FormField>
              </div>
            )}

            {current === "schedule" && (
              <ScheduleFields
                value={draft}
                errors={errors}
                show={show}
                onChange={(values, field) => patch(values, field)}
                meetSlot={<MeetAfterSaveHint />}
              />
            )}

            {current === "fee" && (
              <div className="grid gap-6">
                <TuitionFields
                  value={draft}
                  errors={errors}
                  show={show}
                  startDate={draft.expectedStart}
                  plannedSessions={Number(draft.sessions) || null}
                  onChange={(values, field) => patch(values, field)}
                />
                <FormField
                  className="max-w-56 border-t pt-5"
                  label={
                    <>
                      {t("m02ClassroomsCapacity")}{" "}
                      <span aria-hidden className="text-destructive">
                        *
                      </span>
                    </>
                  }
                  hint={t("m02ClassroomsCapacityHint")}
                  error={errors.capacity}
                  show={show("capacity")}
                >
                  {(props) => (
                    <NumberInput
                      {...props}
                      required
                      suffix={t("m02ClassroomsCapacitySuffix")}
                      value={draft.capacity}
                      onChange={(value) =>
                        patch({ capacity: value }, "capacity")
                      }
                    />
                  )}
                </FormField>
              </div>
            )}

            {current === "students" && (
              <StudentsStep
                students={students}
                picked={picked}
                onChange={setPicked}
                capacity={capacity}
                policy={policy}
                baseFee={draft.baseFee}
                onEditCapacity={() => setStep(indexOf("fee"))}
              />
            )}

            {current === "review" && (
              <div className="grid gap-4">
                {missing.length > 0 && (
                  <section
                    role="alert"
                    className="grid gap-2 rounded-xl border border-amber-300/60 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
                  >
                    <p className="flex items-center gap-2 font-semibold">
                      <TriangleAlert aria-hidden className="size-4" />
                      {t("m02ClassroomsReviewMissingTitle")}
                    </p>
                    <ul className="grid gap-1 pl-6">
                      {missing.map((key) => (
                        <li key={key} className="list-disc">
                          {t(`m02ClassroomsMissing_${key}`)}
                        </li>
                      ))}
                    </ul>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="justify-self-start"
                      onClick={() => setStep(indexOf("schedule"))}
                    >
                      {t("m02ClassroomsWizard_schedule")}
                    </Button>
                  </section>
                )}
                <div className="grid gap-3 lg:grid-cols-2">
                  <ReviewCard
                    title={t("m02ClassroomsWizard_basics")}
                    onEdit={() => setStep(indexOf("basics"))}
                  >
                    <ReviewRow label={t("m02ClassroomsClassName")}>
                      {draft.name.trim()}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsCourse")}>
                      {course?.name}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsDescription")}>
                      {draft.description.trim() ? (
                        <span className="line-clamp-3 whitespace-pre-line">
                          {draft.description.trim()}
                        </span>
                      ) : (
                        notSet
                      )}
                    </ReviewRow>
                  </ReviewCard>
                  <ReviewCard
                    title={t("m02ClassroomsWizard_schedule")}
                    onEdit={() => setStep(indexOf("schedule"))}
                  >
                    <ReviewRow label={t("m02ClassroomsWeekdays")}>
                      {draft.weekdays.length
                        ? weekdayNames(locale, draft.weekdays)
                        : notSet}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsTimeLabel")}>
                      {endTime
                        ? draft.perDayTimes
                          ? t("m02ClassroomsPerDayTimesValue", {
                              minutes: minutes!,
                            })
                          : `${draft.startTime} – ${endTime}`
                        : notSet}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsStart")}>
                      {draft.expectedStart
                        ? longDate(draft.expectedStart)
                        : notSet}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsPlannedSessions")}>
                      {draft.sessions
                        ? t("m02ClassroomsSessionsCount", {
                            count: Number(draft.sessions),
                          })
                        : t("m02ClassroomsContinuous")}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsEnd")}>
                      {end
                        ? longDate(end)
                        : draft.sessions
                          ? notSet
                          : t("m02ClassroomsNoEnd")}
                    </ReviewRow>
                    <ReviewRow label={t("m02ClassroomsMode")}>
                      {draft.mode === "ONLINE"
                        ? t("m02ClassroomsOnline")
                        : t("m02ClassroomsInPerson")}
                    </ReviewRow>
                    <ReviewRow
                      label={
                        draft.mode === "ONLINE"
                          ? t("m02ClassroomsMeetingUrl")
                          : t("m02ClassroomsLocation")
                      }
                    >
                      {draft.mode === "ONLINE"
                        ? draft.meetingUrl
                          ? urlHost(normalizeUrl(draft.meetingUrl))
                          : notSet
                        : draft.location.trim() || notSet}
                    </ReviewRow>
                  </ReviewCard>
                  <ReviewCard
                    title={t("m02ClassroomsWizard_fee")}
                    onEdit={() => setStep(indexOf("fee"))}
                  >
                    {policyRows(t, policy).map((row, index) => (
                      <ReviewRow key={row.label} label={row.label}>
                        {row.value}
                        {index === 0 && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {feeText(draft.baseFee || "0", draft.feeUnit)}
                          </span>
                        )}
                      </ReviewRow>
                    ))}
                    <ReviewRow label={t("m02ClassroomsCapacity")}>
                      {t("m02ClassroomsSeats", { count: capacity })}
                    </ReviewRow>
                  </ReviewCard>
                  <ReviewCard
                    title={t("m02ClassroomsWizard_students")}
                    onEdit={() => setStep(indexOf("students"))}
                  >
                    <ReviewRow label={t("m02ClassroomsReviewEnrollOnOpen")}>
                      {picked.length
                        ? t("m02ClassroomsStudentsCount", {
                            count: picked.length,
                          })
                        : notSet}
                    </ReviewRow>
                    {picked.map((row) => (
                      <ReviewRow
                        key={row.student.id}
                        label={row.student.name || row.student.email}
                      >
                        {feeChoiceText(
                          t,
                          policy,
                          resolveFeeChoice(policy, row.choice) ?? null,
                        ) ?? "—"}
                      </ReviewRow>
                    ))}
                  </ReviewCard>
                </div>
                <Note tone={missing.length ? "warning" : "info"}>
                  {missing.length
                    ? t(`m02ClassroomsMissing_${missing[0]!}`)
                    : t("m02ClassroomsReviewReady")}
                </Note>
              </div>
            )}
          </div>

          {/* Dính đáy màn hình; trên điện thoại nằm trên thanh tab dưới cùng. */}
          <footer className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t bg-card/95 px-5 py-3 backdrop-blur sm:px-6 md:bottom-0">
            {step === 0 ? (
              <Link
                href="/giaovien/lop-hoc"
                className={cn(buttonVariants({ variant: "ghost" }), "min-h-11")}
              >
                {t("m02ClassroomsCancel")}
              </Link>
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
            <Button
              type="submit"
              className="min-h-11 hover:bg-[var(--primary-hover)]"
              disabled={
                saving || !courseId || (step === LAST && missing.length > 0)
              }
            >
              {step < LAST ? (
                <>
                  {t("m02ClassroomsStepNext")}
                  <ArrowRight aria-hidden />
                </>
              ) : (
                <>
                  <Rocket aria-hidden />
                  {t("m02ClassroomsCreateAndOpen")}
                </>
              )}
            </Button>
          </footer>
        </div>
      </form>
    </div>
  );
}

function Note({
  tone,
  children,
}: {
  tone: "info" | "warning";
  children: React.ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm",
        tone === "warning"
          ? "border-amber-300/60 bg-amber-50 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
          : "border-primary/20 bg-primary/5",
      )}
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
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
          className="text-primary"
          aria-label={`${t("m02ClassroomsReviewEdit")} ${title}`}
          onClick={onEdit}
        >
          <Pencil aria-hidden />
          {t("m02ClassroomsReviewEdit")}
        </Button>
      </div>
      <dl className="grid gap-y-1.5 text-sm">{children}</dl>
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
    <div className="flex items-baseline justify-between gap-3 border-b border-dashed py-1 last:border-b-0">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}
