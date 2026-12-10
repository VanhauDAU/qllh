"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FilePlus2,
  Info,
  MapPin,
  Pencil,
  Plus,
  Rocket,
  TriangleAlert,
  Video,
} from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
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
import { BackButton } from "@/features/portals/shared/back-navigation";
import { EmptyState } from "@/features/portals/shared/data-panel";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import {
  ExistingStudentPicker,
  type ExistingStudent,
} from "@/features/m02/admissions/teacher/existing-students";
import type { ClassDetail } from "../class-detail/types";
import { FeeFields } from "../fee-fields";
import { FormField, UrlInput } from "../form-fields";
import {
  feePayload,
  normalizeUrl,
  urlHost,
  validateClassDraft,
  type ClassDraft,
} from "../form-logic";
import {
  ScheduleFields,
  ScheduleSummary,
  withPlannedEnd,
} from "../schedule-fields";

type CourseOption = { id: string; name: string; status: string };
type ClassOption = { id: string; code: string; name: string };
type Field = keyof ClassDraft;
type Source = "NEW" | "CLONE";

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";
const STUDENTS_MAX = M02_LIMITS.bulkInviteMax;

const EMPTY: ClassDraft = {
  name: "",
  description: "",
  capacity: "20",
  baseFee: "0",
  feeUnit: "COURSE",
  feePackageSessions: "",
  mode: "ONLINE",
  location: "",
  meetingUrl: "",
  expectedStart: "",
  expectedEnd: "",
  sessions: "",
  weekdays: [],
  startTime: "",
  endTime: "",
  timezone: DEFAULT_TIMEZONE,
  autoEnd: true,
};

const STEPS = [
  { id: "source", fields: [] },
  { id: "basics", fields: ["name", "description"] },
  { id: "delivery", fields: ["meetingUrl", "location", "capacity"] },
  {
    id: "schedule",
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
  { id: "fee", fields: ["baseFee", "feePackageSessions"] },
  { id: "students", fields: [] },
  { id: "review", fields: [] },
] as const satisfies readonly { id: string; fields: readonly Field[] }[];
type StepId = (typeof STEPS)[number]["id"];
const LAST = STEPS.length - 1;
const indexOf = (id: StepId) => STEPS.findIndex((item) => item.id === id);

/**
 * Trang tạo lớp (theo mẫu wizard nhiều bước, cột bước bên trái): Nguồn →
 * Thông tin chung → Hình thức → Lịch học → Học phí → Học viên → Xem lại.
 * "Lưu nháp" tạo lớp Nháp; "Tạo và mở lớp" tạo, kích hoạt, sinh buổi học từ
 * lịch dự kiến (nếu đủ) và ghi danh học viên đã chọn.
 */
export function ClassCreatePage({
  initialCourseId,
}: {
  initialCourseId: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const feeText = useFeeText();
  const router = useRouter();
  const bodyRef = useRef<HTMLDivElement>(null);

  const [courses, setCourses] = useState<CourseOption[] | null>(null);
  const [courseId, setCourseId] = useState("");
  const [draft, setDraft] = useState<ClassDraft>(EMPTY);
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [showDescription, setShowDescription] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const [source, setSource] = useState<Source>("NEW");
  const [classes, setClasses] = useState<ClassOption[] | null>(null);
  const [cloneId, setCloneId] = useState("");
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);

  const [students, setStudents] = useState<ExistingStudent[] | null>(null);
  const [studentIds, setStudentIds] = useState<string[]>([]);

  // Khóa học đang hoạt động; chọn sẵn khóa trong URL nếu hợp lệ.
  useEffect(() => {
    let alive = true;
    void apiRequest<{ items: CourseOption[] }>(
      "/api/m02/courses?limit=100",
    ).then((result) => {
      if (!alive) return;
      const active = result.ok
        ? result.data.items.filter((item) => item.status === "ACTIVE")
        : [];
      setCourses(active);
      setCourseId(
        active.some((item) => item.id === initialCourseId)
          ? initialCourseId
          : (active[0]?.id ?? ""),
      );
    });
    return () => {
      alive = false;
    };
  }, [initialCourseId]);

  // Danh sách lớp để nhân bản: chỉ tải khi chọn "Nhân bản lớp".
  useEffect(() => {
    if (source !== "CLONE" || classes) return;
    let alive = true;
    void apiRequest<{ items: ClassOption[] }>(
      "/api/m02/classes?limit=100&sort=updatedAt",
    ).then((result) => {
      if (alive) setClasses(result.ok ? result.data.items : []);
    });
    return () => {
      alive = false;
    };
  }, [source, classes]);

  // Học viên có sẵn: tải khi tới bước Học viên.
  const studentsStep = indexOf("students");
  useEffect(() => {
    if (reached < studentsStep || students) return;
    let alive = true;
    void apiRequest<ExistingStudent[]>("/api/m02/students/addable").then(
      (result) => {
        if (alive) setStudents(result.ok ? result.data : []);
      },
    );
    return () => {
      alive = false;
    };
  }, [reached, studentsStep, students]);

  const effective = withPlannedEnd(draft);
  const errors = validateClassDraft(effective);
  const capacity = Number(draft.capacity) || 0;
  const overCapacity = studentIds.length > capacity;
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(EMPTY) || studentIds.length > 0;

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
          '[aria-invalid="true"], input:not([type=hidden]):not([type=checkbox]), textarea, select, button[role=radio]',
        )
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  const stepHasErrors = (index: number) => {
    const item = STEPS[index]!;
    if (item.id === "basics" && !courseId) return true;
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
    // Link học, ngày học và học viên không chép (giống nhân bản lớp, CLASS-021).
    setDraft({
      ...EMPTY,
      name: t("m02ClassroomsCopyName", { name: from.name }).slice(
        0,
        M02_LIMITS.nameMax,
      ),
      description: from.description ?? "",
      capacity: String(from.capacity),
      baseFee: from.baseFee,
      feeUnit: from.feeUnit,
      feePackageSessions: from.feePackageSessions
        ? String(from.feePackageSessions)
        : "",
      mode: from.mode,
      location: from.location ?? "",
      sessions: from.plannedSessions ? String(from.plannedSessions) : "",
      weekdays: from.plannedWeekdays ?? [],
      startTime: from.plannedStartTime ?? "",
      endTime: from.plannedEndTime ?? "",
      timezone: from.timezone,
    });
    if (from.description) setShowDescription(true);
    if (courses?.some((item) => item.id === from.course.id))
      setCourseId(from.course.id);
    setCopiedFrom(`${from.code} · ${from.name}`);
  }

  async function createDraftClass() {
    const hasTime = Boolean(effective.startTime && effective.endTime);
    return apiRequest<{ id: string; version: number }>("/api/m02/classes", {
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
        ...feePayload(effective),
        timezone: effective.timezone,
        plannedWeekdays: effective.weekdays,
        plannedStartTime: hasTime ? effective.startTime : null,
        plannedEndTime: hasTime ? effective.endTime : null,
        plannedSessions: effective.sessions ? Number(effective.sessions) : null,
      },
    });
  }

  async function saveDraft() {
    if (saving || !validateAll()) return;
    setSaving(true);
    const created = await createDraftClass();
    if (!created.ok) {
      setSaving(false);
      toast.error(errorText(created.code));
      return;
    }
    setDone(true);
    toast.success(t("m02ClassroomsDraftSaved"));
    router.push(`/giaovien/lop-hoc/${created.data.id}`);
  }

  async function createAndOpen() {
    if (saving || !validateAll()) return;
    setSaving(true);
    const created = await createDraftClass();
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
      router.push(detailHref);
      return;
    }
    toast.success(t("m02ClassroomsOpened"));

    let target = detailHref;
    if (planComplete) {
      const plan = await apiRequest<
        | { status: "CREATED"; created: number }
        | { status: "NEEDS_REVIEW"; reason: string }
      >(`/api/m03/classes/${encodeURIComponent(classId)}/schedule/from-plan`, {
        body: {},
      });
      if (plan.ok && plan.data.status === "CREATED")
        toast.success(
          t("m03SchedulePlanCreated", { count: plan.data.created }),
        );
      else {
        toast.warning(t("m03SchedulePlanNeedsReview"));
        target = `${detailHref}?tab=lich-hoc`;
      }
    }

    if (studentIds.length) {
      const added = await apiRequest<{
        results: { studentId: string; outcome: string }[];
      }>(`/api/m02/classes/${encodeURIComponent(classId)}/members`, {
        body: { studentIds },
      });
      const ok = added.ok
        ? added.data.results.filter((row) => row.outcome === "ADDED").length
        : 0;
      if (ok) toast.success(t("m02ClassroomsStudentsAdded", { count: ok }));
      if (ok < studentIds.length) {
        toast.warning(
          t("m02ClassroomsStudentsAddFailed", {
            count: studentIds.length - ok,
          }),
        );
        target = `${detailHref}?tab=hoc-vien`;
      }
    }
    router.push(target);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < LAST) goTo(step + 1);
    else void createAndOpen();
  }

  const planComplete = Boolean(
    effective.weekdays.length &&
    effective.startTime &&
    effective.endTime &&
    effective.expectedStart &&
    (effective.sessions || effective.expectedEnd),
  );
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

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4">
      <BackButton
        fallbackHref="/giaovien/lop-hoc"
        fallbackLabel={t("navClasses")}
      />
      <form
        noValidate
        onSubmit={submit}
        className="grid overflow-hidden rounded-2xl border bg-card shadow-xs md:grid-cols-[15rem_minmax(0,1fr)]"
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
                            setDraft(EMPTY);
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
              </div>
            )}

            {current === "delivery" && (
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
              </div>
            )}

            {current === "schedule" && (
              <ScheduleFields
                value={draft}
                errors={errors}
                show={show}
                onChange={(values, field) => patch(values, field)}
              />
            )}

            {current === "fee" && (
              <FeeFields
                value={draft}
                errors={errors}
                show={show}
                plannedSessions={Number(effective.sessions) || null}
                onChange={(values, field) => patch(values, field)}
              />
            )}

            {current === "students" && (
              <div className="grid gap-3">
                <ExistingStudentPicker
                  students={students}
                  selected={studentIds}
                  onChange={setStudentIds}
                />
                <p
                  aria-live="polite"
                  className={cn(
                    "text-xs",
                    overCapacity ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {overCapacity
                    ? t("m02ClassroomsStudentsOverCapacity", { capacity })
                    : t("m02ClassroomsStudentsSelected", {
                        count: studentIds.length,
                        max: Math.min(STUDENTS_MAX, capacity || STUDENTS_MAX),
                      })}
                </p>
              </div>
            )}

            {current === "review" && (
              <div className="grid gap-3">
                <Note tone={planComplete ? "info" : "warning"}>
                  {planComplete
                    ? t("m02ClassroomsReviewPlanReady")
                    : t("m02ClassroomsReviewNoPlan")}
                </Note>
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
                  {draft.description.trim() && (
                    <ReviewRow label={t("m02ClassroomsDescription")} wide>
                      <span className="line-clamp-3 whitespace-pre-line">
                        {draft.description.trim()}
                      </span>
                    </ReviewRow>
                  )}
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsWizard_delivery")}
                  onEdit={() => setStep(indexOf("delivery"))}
                >
                  <ReviewRow label={t("m02ClassroomsMode")}>
                    {draft.mode === "ONLINE"
                      ? t("m02ClassroomsOnline")
                      : t("m02ClassroomsInPerson")}
                  </ReviewRow>
                  <ReviewRow label={t("m02ClassroomsCapacity")}>
                    {t("m02ClassroomsSeats", { count: capacity })}
                  </ReviewRow>
                  <ReviewRow
                    label={
                      draft.mode === "ONLINE"
                        ? t("m02ClassroomsMeetingUrl")
                        : t("m02ClassroomsLocation")
                    }
                    wide
                  >
                    {draft.mode === "ONLINE"
                      ? draft.meetingUrl
                        ? urlHost(normalizeUrl(draft.meetingUrl))
                        : t("m02ClassroomsNotSet")
                      : draft.location.trim() || t("m02ClassroomsNotSet")}
                  </ReviewRow>
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsWizard_schedule")}
                  onEdit={() => setStep(indexOf("schedule"))}
                  plain
                >
                  <ScheduleSummary value={draft} bare />
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsWizard_fee")}
                  onEdit={() => setStep(indexOf("fee"))}
                >
                  <ReviewRow label={t("m02ClassroomsFeeUnit")}>
                    {t(`m02ClassroomsFeeUnit_${draft.feeUnit}`)}
                  </ReviewRow>
                  <ReviewRow label={t("m02ClassroomsWizard_fee")}>
                    {feeText(
                      draft.baseFee || "0",
                      draft.feeUnit,
                      Number(draft.feePackageSessions) || null,
                    )}
                  </ReviewRow>
                </ReviewCard>
                <ReviewCard
                  title={t("m02ClassroomsWizard_students")}
                  onEdit={() => setStep(indexOf("students"))}
                >
                  <ReviewRow label={t("m02ClassroomsWizard_students")} wide>
                    {studentIds.length
                      ? (students ?? [])
                          .filter((row) => studentIds.includes(row.id))
                          .map((row) => row.name || row.email)
                          .join(", ")
                      : t("m02ClassroomsReviewNoStudents")}
                  </ReviewRow>
                </ReviewCard>
              </div>
            )}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-muted/30 px-5 py-3 sm:px-6">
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
            <div className="flex flex-wrap justify-end gap-2">
              {step > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={saving}
                  onClick={() => void saveDraft()}
                >
                  {t("m02ClassroomsSaveDraft")}
                </Button>
              )}
              <Button
                type="submit"
                className="min-h-11 hover:bg-[var(--primary-hover)]"
                disabled={saving || !courseId}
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
            </div>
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
  plain = false,
  children,
}: {
  title: string;
  onEdit: () => void;
  /** Nội dung tự có cấu trúc (không phải cặp nhãn–giá trị): không bọc `<dl>`. */
  plain?: boolean;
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
      {plain ? (
        children
      ) : (
        <dl className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          {children}
        </dl>
      )}
    </section>
  );
}

function ReviewRow({
  label,
  wide = false,
  children,
}: {
  label: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-3 border-b border-dashed py-1 last:border-b-0",
        wide && "sm:col-span-2",
      )}
    >
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}
