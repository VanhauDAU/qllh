"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  CalendarClock,
  ImageIcon,
  Info,
  Loader2,
  Lock,
  MapPin,
  NotebookPen,
  Upload,
  Video,
} from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { MediaImage } from "@/features/portals/shared/media-image";
import { DefaultClassCover } from "../default-class-cover";
import { FeeFields } from "../fee-fields";
import { FormField, UrlInput } from "../form-fields";
import {
  capacityError,
  feePayload,
  normalizeUrl,
  validateClassDraft,
  type ClassDraft,
} from "../form-logic";
import {
  ScheduleFields,
  withPlannedEnd,
  type ScheduleDraft,
} from "../schedule-fields";
import { TabScroller } from "@/features/portals/shared/tab-scroller";
import { tabHref, type ClassDetail, type SettingsSectionId } from "./types";

type CourseOption = { id: string; name: string; status: string };
type Draft = Omit<ClassDraft, "capacity" | "sessions"> & {
  capacity: string;
  sessions: string;
  courseId: string;
  note: string;
};

const SECTIONS = [
  { id: "thong-tin", label: "m02ClassroomsSettingsGeneral", icon: Info },
  { id: "hinh-thuc", label: "m02ClassroomsNavDelivery", icon: Video },
  {
    id: "lich-hoc",
    label: "m02ClassroomsPlannedSchedule",
    icon: CalendarClock,
  },
  { id: "anh-lop", label: "m02ClassroomsImage", icon: ImageIcon },
  { id: "ghi-chu", label: "m02ClassroomsNote", icon: NotebookPen },
] as const satisfies readonly {
  id: SettingsSectionId;
  label: string;
  icon: unknown;
}[];

function fromDetail(detail: ClassDetail): Draft {
  return {
    courseId: detail.course.id,
    name: detail.name,
    description: detail.description ?? "",
    capacity: String(detail.capacity),
    baseFee: detail.baseFee,
    feeUnit: detail.feeUnit,
    feePackageSessions: detail.feePackageSessions
      ? String(detail.feePackageSessions)
      : "",
    mode: detail.mode,
    location: detail.location ?? "",
    meetingUrl: detail.meetingUrl ?? "",
    expectedStart: detail.expectedStart?.slice(0, 10) ?? "",
    expectedEnd: detail.expectedEnd?.slice(0, 10) ?? "",
    sessions: detail.plannedSessions ? String(detail.plannedSessions) : "",
    weekdays: detail.plannedWeekdays ?? [],
    startTime: detail.plannedStartTime ?? "",
    endTime: detail.plannedEndTime ?? "",
    timezone: detail.timezone,
    // Giữ ngày kết thúc đã lưu; giáo viên bấm "Tự tính lại" nếu muốn theo số buổi.
    autoEnd: false,
    note: detail.note?.body ?? "",
  };
}

const INFO_FIELDS = [
  "name",
  "description",
  "mode",
  "location",
  "meetingUrl",
  "baseFee",
  "feeUnit",
  "feePackageSessions",
  "expectedStart",
  "expectedEnd",
  "sessions",
  "weekdays",
  "startTime",
  "endTime",
  "timezone",
] as const;

/** Mục chứa từng trường, để khi lưu bị lỗi thì chuyển đúng mục đang có lỗi. */
const FIELD_SECTION: Record<string, SettingsSectionId> = {
  name: "thong-tin",
  description: "thong-tin",
  meetingUrl: "hinh-thuc",
  location: "hinh-thuc",
  capacity: "hinh-thuc",
  baseFee: "hinh-thuc",
  feePackageSessions: "hinh-thuc",
};

/**
 * Cài đặt lớp chia mục (mục lục bên trái) với một thanh "Lưu thay đổi" chung,
 * thay cho nhiều nút Lưu rải rác. Remount theo version sau mỗi lần lưu.
 */
export function SettingsTab({
  detail,
  courses,
  section,
  onSaved,
}: {
  detail: ClassDetail;
  courses: CourseOption[];
  section?: string;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const router = useRouter();
  const active: SettingsSectionId =
    SECTIONS.find((item) => item.id === section)?.id ?? "thong-tin";
  const errorText = useErrorText();
  const initial = useMemo(() => fromDetail(detail), [detail]);
  const [draft, setDraft] = useState<Draft>(initial);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const editable = detail.status === "DRAFT" || detail.status === "ACTIVE";

  const effective = withPlannedEnd(draft);
  const errors = {
    ...validateClassDraft({ ...effective, capacity: "1" }),
    ...(capacityError(draft.capacity)
      ? { capacity: capacityError(draft.capacity)! }
      : {}),
  };
  const show = (field: string) => submitted || touched.has(field);
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const infoDirty = INFO_FIELDS.some(
    (field) =>
      !same(
        field === "expectedEnd" ? effective.expectedEnd : draft[field],
        initial[field],
      ),
  );
  const courseDirty = draft.courseId !== initial.courseId;
  const capacityDirty = draft.capacity !== initial.capacity;
  const noteDirty = draft.note !== initial.note;
  const dirty = infoDirty || courseDirty || capacityDirty || noteDirty;

  const patch = (values: Partial<Draft>, field: string) => {
    setDraft((current) => ({ ...current, ...values }));
    setTouched((current) => new Set(current).add(field));
  };

  // Cảnh báo khi rời trang mà còn thay đổi chưa lưu.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) {
      toast.error(t("m02ClassroomsFixErrors"));
      // Lỗi có thể nằm ở mục đang ẩn: chuyển tới mục đầu tiên có lỗi rồi focus.
      const first = Object.keys(errors)[0]!;
      const target = FIELD_SECTION[first] ?? "lich-hoc";
      if (target !== active)
        router.replace(tabHref("cai-dat", target), { scroll: false });
      window.setTimeout(
        () =>
          document
            .querySelector<HTMLElement>('#class-settings [aria-invalid="true"]')
            ?.focus(),
        150,
      );
      return;
    }
    setSaving(true);
    let version = detail.version;
    const step = async (
      run: boolean,
      path: string,
      method: "POST" | "PATCH" | "PUT",
      body: Record<string, unknown>,
    ) => {
      if (!run) return true;
      const result = await apiRequest<{ version?: number }>(path, {
        method,
        body,
      });
      if (!result.ok) {
        toast.error(errorText(result.code));
        return false;
      }
      if (typeof result.data?.version === "number")
        version = result.data.version;
      return true;
    };
    const base = `/api/m02/classes/${encodeURIComponent(detail.id)}`;
    const hasTime = Boolean(effective.startTime && effective.endTime);
    // Chuỗi && chỉ dựng body của bước sau khi bước trước xong, nên `version`
    // luôn là phiên bản mới nhất server trả về.
    const ok =
      (await step(courseDirty, `${base}/change-course`, "POST", {
        courseId: draft.courseId,
        expectedVersion: version,
      })) &&
      (await step(infoDirty, base, "PATCH", {
        name: draft.name.trim(),
        description: draft.description,
        mode: draft.mode,
        location: draft.mode === "IN_PERSON" ? draft.location : "",
        meetingUrl:
          draft.mode === "ONLINE" && draft.meetingUrl
            ? normalizeUrl(draft.meetingUrl)
            : null,
        expectedStart: effective.expectedStart || null,
        expectedEnd: effective.expectedEnd || null,
        ...feePayload(draft),
        timezone: draft.timezone,
        plannedWeekdays: draft.weekdays,
        plannedStartTime: hasTime ? draft.startTime : null,
        plannedEndTime: hasTime ? draft.endTime : null,
        plannedSessions: draft.sessions ? Number(draft.sessions) : null,
        expectedVersion: version,
      })) &&
      (await step(capacityDirty, `${base}/capacity`, "POST", {
        capacity: Number(draft.capacity),
        expectedVersion: version,
      })) &&
      (await step(noteDirty, `${base}/note`, "PUT", {
        body: draft.note,
        expectedVersion: detail.note?.version ?? 0,
      }));
    setSaving(false);
    if (ok) toast.success(t("m02ClassroomsSaved"));
    onSaved();
  }

  return (
    <form
      id="class-settings"
      noValidate
      onSubmit={save}
      className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-6"
    >
      <div className="min-w-0 self-start rounded-2xl border bg-card p-1.5 shadow-xs lg:sticky lg:top-24">
        <TabScroller
          label={t("m02ClassroomsSettingsSections")}
          navClassName="rounded-xl"
        >
          <ul className="flex gap-1 lg:grid">
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const current = id === active;
              return (
                <li key={id} className="shrink-0">
                  <Link
                    href={tabHref("cai-dat", id)}
                    replace
                    scroll={false}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden className="size-4 shrink-0" />
                    {t(label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </TabScroller>
      </div>

      <div className="grid min-w-0 gap-4">
        {!editable && (
          <p className="flex items-center gap-2 rounded-xl border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
            <Lock aria-hidden className="size-4 shrink-0" />
            {t("m02ClassroomsReadOnlyClass")}
          </p>
        )}

        <fieldset disabled={!editable || saving} className="contents">
          {active === "thong-tin" && (
            <Section id="thong-tin" title={t("m02ClassroomsSettingsGeneral")}>
              <FormField
                label={t("m02ClassroomsCourse")}
                hint={
                  detail.status === "DRAFT"
                    ? undefined
                    : t("m02ClassroomsCourseLocked")
                }
              >
                {(props) =>
                  detail.status === "DRAFT" ? (
                    <NativeSelect
                      {...props}
                      className="w-full"
                      value={draft.courseId}
                      onChange={(event) =>
                        patch({ courseId: event.target.value }, "courseId")
                      }
                    >
                      {!courses.some(
                        (course) => course.id === detail.course.id,
                      ) && (
                        <NativeSelectOption value={detail.course.id}>
                          {detail.course.name}
                        </NativeSelectOption>
                      )}
                      {courses.map((course) => (
                        <NativeSelectOption key={course.id} value={course.id}>
                          {course.name}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                  ) : (
                    <Input {...props} readOnly value={detail.course.name} />
                  )
                }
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
                    value={draft.name}
                    onChange={(event) =>
                      patch({ name: event.target.value }, "name")
                    }
                  />
                )}
              </FormField>
              <FormField
                className="sm:col-span-2"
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
                      patch({ description: event.target.value }, "description")
                    }
                  />
                )}
              </FormField>
            </Section>
          )}
          {active === "hinh-thuc" && (
            <Section id="hinh-thuc" title={t("m02ClassroomsSettingsDelivery")}>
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
                          "flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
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
              <div className="grid gap-3 border-t pt-4 sm:col-span-2">
                <FeeFields
                  value={draft}
                  errors={errors}
                  show={show}
                  plannedSessions={Number(effective.sessions) || null}
                  onChange={(values, field) => patch(values, field)}
                />
                <p className="flex items-start gap-1.5 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                  <Info aria-hidden className="mt-px size-3.5 shrink-0" />
                  {t("m02ClassroomsFeeSnapshotNote")}
                </p>
              </div>
            </Section>
          )}
          {active === "lich-hoc" && (
            <Section
              id="lich-hoc"
              title={t("m02ClassroomsPlannedSchedule")}
              single
            >
              <ScheduleFields
                value={draft as ScheduleDraft}
                errors={errors}
                show={show}
                onChange={(values, field) => patch(values, field)}
              />
            </Section>
          )}
        </fieldset>

        {active === "anh-lop" && (
          <ImageSection detail={detail} editable={editable} onReady={onSaved} />
        )}

        {active === "ghi-chu" && (
          <Section
            id="ghi-chu"
            title={t("m02ClassroomsNote")}
            description={t("m02ClassroomsNoteHint")}
            single
          >
            <FormField
              label={t("m02ClassroomsNote")}
              counter={{ value: draft.note.length, max: 5000 }}
            >
              {(props) => (
                <Textarea
                  {...props}
                  rows={4}
                  maxLength={5000}
                  disabled={saving}
                  value={draft.note}
                  onChange={(event) =>
                    patch({ note: event.target.value }, "note")
                  }
                />
              )}
            </FormField>
          </Section>
        )}

        {dirty && (
          <div
            role="region"
            aria-label={t("m02ClassroomsUnsavedChanges")}
            className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-popover/95 px-4 py-3 shadow-lg backdrop-blur md:bottom-4"
          >
            <span className="text-sm font-medium">
              {t("m02ClassroomsUnsavedChanges")}
            </span>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(initial);
                  setTouched(new Set());
                  setSubmitted(false);
                }}
              >
                {t("m02ClassroomsDiscard")}
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 aria-hidden className="animate-spin" />}
                {t("m02ClassroomsSaveChanges")}
              </Button>
            </div>
          </div>
        )}
      </div>
    </form>
  );
}

function Section({
  id,
  title,
  description,
  single = false,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  single?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-24 rounded-2xl border bg-card p-5 text-card-foreground shadow-xs"
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">
        {title}
      </h2>
      {description && (
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      )}
      <div className={cn("mt-4 grid gap-4", !single && "sm:grid-cols-2")}>
        {children}
      </div>
    </section>
  );
}

function ImageSection({
  detail,
  editable,
  onReady,
}: {
  detail: ClassDetail;
  editable: boolean;
  onReady: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [assetId, setAssetId] = useState<string | null>(null);
  // Giữ callback mới nhất mà không khởi động lại vòng hỏi trạng thái quét.
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  // Xem trước ngay ảnh vừa chọn (blob: chỉ trong trình duyệt, không tải lên đâu).
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const [status, setStatus] = useState<
    "UPLOADED" | "SCANNING" | "READY" | "REJECTED" | null
  >(null);
  const url = `/api/m02/classes/${encodeURIComponent(detail.id)}/image-uploads`;

  async function upload(file: File | undefined) {
    if (!file) return;
    const extension = file.name.split(".").at(-1)?.toLowerCase();
    if (
      !extension ||
      !["jpg", "jpeg", "png", "webp"].includes(extension) ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      toast.error(errorText("UNSUPPORTED_IMAGE"));
      return;
    }
    if (file.size <= 0 || file.size > 5_000_000) {
      toast.error(errorText("INVALID_SIZE"));
      return;
    }
    setBusy(true);
    setStatus(null);
    setPreview(URL.createObjectURL(file));
    const reserved = await apiRequest<{ id: string; uploadUrl: string }>(url, {
      method: "POST",
      body: {
        originalName: file.name,
        extension,
        declaredMime: file.type,
        bytes: file.size,
      },
    });
    if (!reserved.ok) {
      setBusy(false);
      setPreview(null);
      toast.error(errorText(reserved.code));
      return;
    }
    try {
      const put = await fetch(reserved.data.uploadUrl, {
        method: "PUT",
        headers: { "content-type": file.type },
        body: file,
      });
      if (!put.ok) throw new Error("UPLOAD_FAILED");
    } catch {
      setBusy(false);
      setPreview(null);
      toast.error(errorText("UPLOAD_FAILED"));
      return;
    }
    const completed = await apiRequest(url, {
      method: "PATCH",
      body: { assetId: reserved.data.id },
    });
    setBusy(false);
    if (!completed.ok) {
      setPreview(null);
      toast.error(
        completed.details?.quota
          ? t("m02ClassroomsQuotaExceeded")
          : errorText(completed.code),
      );
      return;
    }
    setAssetId(reserved.data.id);
    setStatus("UPLOADED");
  }

  useEffect(() => {
    if (!assetId || status === "READY" || status === "REJECTED") return;
    const timer = window.setInterval(() => {
      void apiRequest<{
        status: "UPLOADED" | "SCANNING" | "READY" | "REJECTED";
      }>(`${url}?assetId=${encodeURIComponent(assetId)}`).then((result) => {
        if (!result.ok) return;
        setStatus(result.data.status);
        if (result.data.status === "READY") onReadyRef.current();
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [assetId, status, url]);

  return (
    <Section
      id="anh-lop"
      title={t("m02ClassroomsImage")}
      description={t("m02ClassroomsImageHint")}
      single
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,20rem)_1fr] sm:items-start">
        <MediaImage
          assetId={detail.imageAssetId}
          src={status === "REJECTED" ? null : preview}
          alt={t("m02ClassroomsImageAlt", { name: detail.name })}
          className="aspect-video w-full rounded-xl border"
          fallback={
            <DefaultClassCover sizes="(min-width: 640px) 320px, 100vw" />
          }
        >
          {busy || status === "UPLOADED" || status === "SCANNING" ? (
            <p
              role="status"
              className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-background/85 px-3 py-2 text-xs font-medium backdrop-blur-sm"
            >
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {busy
                ? t("m02ClassroomsImageUploading")
                : t("m02ClassroomsImageProcessing")}
            </p>
          ) : null}
        </MediaImage>
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">
            {t("m02ClassroomsImageUsage")}
          </p>
          {editable && (
            <label
              className={cn(
                "relative inline-flex min-h-11 w-fit cursor-pointer items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted focus-within:ring-3 focus-within:ring-ring/50",
                busy && "pointer-events-none opacity-60",
              )}
            >
              {busy ? (
                <Loader2 aria-hidden className="size-4 animate-spin" />
              ) : (
                <Upload aria-hidden className="size-4" />
              )}
              {detail.imageAssetId || preview
                ? t("m02ClassroomsImageChange")
                : t("m02ClassroomsImageUpload")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy}
                onChange={(event) => {
                  void upload(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          )}
          {status === "REJECTED" && (
            <p role="alert" className="text-destructive">
              {t("m02ClassroomsImageRejected")}
            </p>
          )}
        </div>
      </div>
    </Section>
  );
}
