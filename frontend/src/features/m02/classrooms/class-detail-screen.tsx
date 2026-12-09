"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { M02_LIMITS } from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { MediaLink } from "@/features/portals/shared/media-link";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { ClassAdmissionTab } from "@/features/m02/admissions/class-admission-tab";
import { FormField, MoneyInput, UrlInput } from "./form-fields";
import {
  ScheduleFields,
  withPlannedEnd,
  type ScheduleDraft,
} from "./schedule-fields";
import {
  capacityError,
  formatMoney,
  normalizeUrl,
  urlHost,
  validateClassDraft,
} from "./form-logic";

type Detail = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: string;
  version: number;
  capacity: number;
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  meetingUrl: string | null;
  expectedStart: string | null;
  expectedEnd: string | null;
  baseFee: string;
  timezone: string;
  plannedWeekdays: number[];
  plannedStartTime: string | null;
  plannedEndTime: string | null;
  plannedSessions: number | null;
  course: { id: string; code: string; name: string };
  imageAssetId: string | null;
  note: { body: string; version: number } | null;
};
type Stats = {
  capacity: number;
  occupied: number;
  available: number;
  pendingApplications: number;
  liveHolds: number;
  waiting: number;
  members: number;
};
type CompletionPreview = {
  applications: number;
  invitations: number;
  holds: number;
  memberships: number;
};
type Student = {
  id: string;
  code: string;
  name: string;
  status: string;
  joinedAt: string;
};
const tabIds = [
  "tong-quan",
  "tuyen-sinh",
  "hoc-vien",
  "cai-dat",
  "lich-hoc",
  "diem-danh",
  "nhat-ky",
  "tai-lieu",
  "bai-tap",
  "bang-diem",
  "hoc-phi",
] as const;
const tabKeys = [
  "m02ClassroomsTabOverview",
  "m02ClassroomsTabAdmissions",
  "m02ClassroomsTabStudents",
  "m02ClassroomsTabSettings",
  "m02ClassroomsTabSchedule",
  "m02ClassroomsTabAttendance",
  "m02ClassroomsTabJournal",
  "m02ClassroomsTabMaterials",
  "m02ClassroomsTabAssignments",
  "m02ClassroomsTabGrades",
  "m02ClassroomsTabTuition",
] as const;

export function ClassDetailScreen({
  classId,
  tab,
}: {
  classId: string;
  tab?: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const router = useRouter();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [preview, setPreview] = useState<CompletionPreview | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<
    Array<{ id: string; name: string; status: string }>
  >([]);
  const [targetCourseId, setTargetCourseId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<
    "activate" | "complete" | "reopen" | "archive" | "restore" | "delete" | null
  >(null);
  const [completionMode, setCompletionMode] = useState("RESULTS_ONLY");
  const [reopenReason, setReopenReason] = useState("");
  const [note, setNote] = useState("");
  const [capacity, setCapacity] = useState(1);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [mode, setMode] = useState<"ONLINE" | "IN_PERSON">("ONLINE");
  const [location, setLocation] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [baseFee, setBaseFee] = useState("0");
  const [schedule, setSchedule] = useState<ScheduleDraft>({
    expectedStart: "",
    expectedEnd: "",
    sessions: "",
    weekdays: [],
    startTime: "",
    endTime: "",
    timezone: "Asia/Ho_Chi_Minh",
    autoEnd: true,
  });
  const effectiveSchedule = withPlannedEnd(schedule);
  const locale = useLocale();
  const [settingsTouched, setSettingsTouched] = useState<Set<string>>(
    new Set(),
  );
  const [settingsSubmitted, setSettingsSubmitted] = useState(false);
  const touch = (field: string) =>
    setSettingsTouched((current) => new Set(current).add(field));
  const showSetting = (field: string) =>
    settingsSubmitted || settingsTouched.has(field);
  const settingsErrors = validateClassDraft({
    name,
    description,
    capacity: "1",
    baseFee,
    mode,
    location,
    meetingUrl,
    ...effectiveSchedule,
  });
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [imageStatus, setImageStatus] = useState<
    "UPLOADED" | "SCANNING" | "READY" | "REJECTED" | null
  >(null);
  const [imageAssetId, setImageAssetId] = useState<string | null>(null);
  const tabs = tabIds.map((id, index) => ({ id, label: t(tabKeys[index]!) }));
  const active = pickTab(tabs, tab);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await apiRequest<Detail>(`/api/m02/classes/${classId}`);
    if (result.ok) {
      setDetail(result.data);
      setTargetCourseId(result.data.course.id);
      setNote(result.data.note?.body ?? "");
      setCapacity(result.data.capacity);
      setName(result.data.name);
      setDescription(result.data.description ?? "");
      setMode(result.data.mode);
      setLocation(result.data.location ?? "");
      setMeetingUrl(result.data.meetingUrl ?? "");
      setBaseFee(result.data.baseFee);
      setSchedule({
        expectedStart: result.data.expectedStart?.slice(0, 10) ?? "",
        expectedEnd: result.data.expectedEnd?.slice(0, 10) ?? "",
        sessions: result.data.plannedSessions
          ? String(result.data.plannedSessions)
          : "",
        weekdays: result.data.plannedWeekdays ?? [],
        startTime: result.data.plannedStartTime ?? "",
        endTime: result.data.plannedEndTime ?? "",
        timezone: result.data.timezone,
        // Giữ ngày kết thúc đã lưu; giáo viên bấm "Tự tính lại" nếu muốn theo số buổi.
        autoEnd: false,
      });
      setError(null);
    } else setError(result.code);
    setLoading(false);
  }, [classId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void apiRequest<{
      items: Array<{ id: string; name: string; status: string }>;
    }>("/api/m02/courses?status=ACTIVE&limit=100").then((result) => {
      if (result.ok) setCourses(result.data.items);
    });
  }, []);
  useEffect(() => {
    if (active === "tong-quan")
      void apiRequest<Stats>(`/api/m02/classes/${classId}/stats`).then(
        (result) => {
          if (result.ok) setStats(result.data);
        },
      );
    if (active === "hoc-vien" || active === "cai-dat")
      void apiRequest<Student[]>(`/api/m02/classes/${classId}/students`).then(
        (result) => {
          if (result.ok) setStudents(result.data);
        },
      );
  }, [active, classId]);
  useEffect(() => {
    if (confirm === "complete")
      void apiRequest<CompletionPreview>(
        `/api/m02/classes/${classId}/completion-preview`,
      ).then((result) => {
        if (result.ok) setPreview(result.data);
      });
    else setPreview(null);
  }, [confirm, classId]);

  async function saveCapacity() {
    if (!detail) return;
    setSaving(true);
    const result = await apiRequest(`/api/m02/classes/${classId}/capacity`, {
      method: "POST",
      body: { capacity, expectedVersion: detail.version },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    void load();
  }
  async function changeCourse() {
    if (!detail) return;
    setSaving(true);
    const result = await apiRequest(
      `/api/m02/classes/${classId}/change-course`,
      {
        method: "POST",
        body: { courseId: targetCourseId, expectedVersion: detail.version },
      },
    );
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    void load();
  }
  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detail) return;
    setSettingsSubmitted(true);
    if (Object.keys(settingsErrors).length > 0) {
      toast.error(t("m02ClassroomsFixErrors"));
      return;
    }
    setSaving(true);
    const result = await apiRequest(`/api/m02/classes/${classId}`, {
      method: "PATCH",
      body: {
        name,
        description,
        mode,
        location,
        meetingUrl:
          mode === "ONLINE" && meetingUrl ? normalizeUrl(meetingUrl) : null,
        expectedStart: effectiveSchedule.expectedStart || null,
        expectedEnd: effectiveSchedule.expectedEnd || null,
        baseFee: baseFee || "0",
        timezone: effectiveSchedule.timezone,
        plannedWeekdays: effectiveSchedule.weekdays,
        plannedStartTime:
          effectiveSchedule.startTime && effectiveSchedule.endTime
            ? effectiveSchedule.startTime
            : null,
        plannedEndTime:
          effectiveSchedule.startTime && effectiveSchedule.endTime
            ? effectiveSchedule.endTime
            : null,
        plannedSessions: effectiveSchedule.sessions
          ? Number(effectiveSchedule.sessions)
          : null,
        expectedVersion: detail.version,
      },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    void load();
  }
  async function saveNote() {
    if (!detail) return;
    setSaving(true);
    const result = await apiRequest(`/api/m02/classes/${classId}/note`, {
      method: "PUT",
      body: { body: note, expectedVersion: detail.note?.version ?? 0 },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    void load();
  }
  async function uploadImage(file: File | undefined) {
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
    setSaving(true);
    const url = `/api/m02/classes/${encodeURIComponent(classId)}/image-uploads`;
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
      setSaving(false);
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
      setSaving(false);
      toast.error(errorText("UPLOAD_FAILED"));
      return;
    }
    const completed = await apiRequest(url, {
      method: "PATCH",
      body: { assetId: reserved.data.id },
    });
    setSaving(false);
    if (!completed.ok) {
      toast.error(
        completed.details?.quota
          ? t("m02ClassroomsQuotaExceeded")
          : errorText(completed.code),
      );
      return;
    }
    setImageAssetId(reserved.data.id);
    setImageStatus("UPLOADED");
  }
  useEffect(() => {
    if (!imageAssetId || imageStatus === "READY" || imageStatus === "REJECTED")
      return;
    const timer = window.setInterval(() => {
      void apiRequest<{
        status: "UPLOADED" | "SCANNING" | "READY" | "REJECTED";
      }>(
        `/api/m02/classes/${encodeURIComponent(classId)}/image-uploads?assetId=${encodeURIComponent(imageAssetId)}`,
      ).then((result) => {
        if (result.ok) {
          setImageStatus(result.data.status);
          if (result.data.status === "READY") void load();
        }
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [classId, imageAssetId, imageStatus, load]);
  async function clone() {
    if (!detail) return;
    const result = await apiRequest<{ id: string }>(
      `/api/m02/classes/${classId}/clone`,
      { method: "POST", body: { expectedVersion: detail.version } },
    );
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    router.push(`/giaovien/lop-hoc/${result.data.id}`);
  }
  const statusText = (status: string) =>
    status === "DRAFT"
      ? t("m02ClassroomsDraft")
      : status === "ACTIVE"
        ? t("m02ClassroomsActive")
        : status === "COMPLETED"
          ? t("m02ClassroomsCompleted")
          : t("m02ClassroomsArchived");
  const memberStatusText = (status: string) =>
    status === "ACTIVE"
      ? t("m02ClassroomsActive")
      : status === "COMPLETED"
        ? t("m02ClassroomsCompleted")
        : status === "PAUSED"
          ? t("m02ClassroomsPaused")
          : status === "TRANSFERRED"
            ? t("m02ClassroomsTransferred")
            : t("m02ClassroomsWithdrawn");

  return (
    <div>
      <BackButton
        fallbackHref="/giaovien/lop-hoc"
        fallbackLabel={t("m02ClassroomsClassesTitle")}
      />
      {loading ? (
        <p>{t("m02ClassroomsLoading")}</p>
      ) : error ? (
        <div role="alert">
          <p>{errorText(error)}</p>
          <Button onClick={() => void load()}>{t("m02ClassroomsRetry")}</Button>
        </div>
      ) : detail ? (
        <>
          <PageHeader
            title={`${detail.name} · ${detail.code}`}
            description={`${detail.course.name} · ${statusText(detail.status)}`}
          />
          <SectionTabs
            tabs={tabs}
            active={active}
            label={t("m02ClassroomsClassesTitle")}
          />
          {active === "tong-quan" && (
            <DataPanel title={t("m02ClassroomsTabOverview")}>
              <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {stats ? (
                  [
                    [t("m02ClassroomsCapacity"), stats.capacity],
                    [t("m02ClassroomsOccupied"), stats.occupied],
                    [t("m02ClassroomsAvailable"), stats.available],
                    [t("m02ClassroomsPending"), stats.pendingApplications],
                    [t("m02ClassroomsHolds"), stats.liveHolds],
                    [t("m02ClassroomsWaiting"), stats.waiting],
                    [t("m02ClassroomsTabStudents"), stats.members],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border p-3">
                      <p className="text-sm text-muted-foreground">{label}</p>
                      <p className="text-xl font-semibold">{value}</p>
                    </div>
                  ))
                ) : (
                  <p>{t("m02ClassroomsLoading")}</p>
                )}
              </div>
            </DataPanel>
          )}
          {active === "tuyen-sinh" && (
            <ClassAdmissionTab
              classId={classId}
              readOnly={detail.status !== "ACTIVE"}
            />
          )}
          {active === "hoc-vien" && (
            <DataPanel
              title={t("m02ClassroomsTabStudents")}
              actions={
                <a
                  href={`/api/m02/classes/${encodeURIComponent(classId)}/students/export.csv`}
                  className={buttonVariants({ variant: "outline" })}
                  download
                >
                  {t("m02ClassroomsExportStudents")}
                </a>
              }
            >
              {students.length ? (
                <div className="divide-y">
                  {students.map((student) => (
                    <div
                      key={student.id}
                      className="flex flex-wrap gap-4 p-4 text-sm"
                    >
                      <span>{student.code}</span>
                      <span className="font-medium">{student.name}</span>
                      <span>{memberStatusText(student.status)}</span>
                      <time>
                        {new Date(student.joinedAt).toLocaleDateString()}
                      </time>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title={t("m02ClassroomsNoData")} />
              )}
            </DataPanel>
          )}
          {active === "cai-dat" && (
            <div className="grid gap-4">
              {(detail.status === "DRAFT" || detail.status === "ACTIVE") && (
                <DataPanel title={t("m02ClassroomsClassEdit")}>
                  <form
                    noValidate
                    onSubmit={saveSettings}
                    className="grid gap-4 p-4 sm:grid-cols-2"
                  >
                    <FormField
                      label={t("m02ClassroomsClassName")}
                      error={settingsErrors.name}
                      show={showSetting("name")}
                      counter={{
                        value: name.trim().length,
                        max: M02_LIMITS.nameMax,
                      }}
                    >
                      {(props) => (
                        <Input
                          {...props}
                          value={name}
                          onChange={(event) => {
                            touch("name");
                            setName(event.target.value);
                          }}
                        />
                      )}
                    </FormField>
                    <FormField label={t("m02ClassroomsMode")}>
                      {(props) => (
                        <NativeSelect
                          {...props}
                          className="w-full"
                          value={mode}
                          onChange={(event) =>
                            setMode(event.target.value as typeof mode)
                          }
                        >
                          <NativeSelectOption value="ONLINE">
                            {t("m02ClassroomsOnline")}
                          </NativeSelectOption>
                          <NativeSelectOption value="IN_PERSON">
                            {t("m02ClassroomsInPerson")}
                          </NativeSelectOption>
                        </NativeSelect>
                      )}
                    </FormField>
                    <FormField
                      className="sm:col-span-2"
                      label={t("m02ClassroomsDescription")}
                      error={settingsErrors.description}
                      show={showSetting("description")}
                      counter={{
                        value: description.trim().length,
                        max: M02_LIMITS.descriptionMax,
                      }}
                    >
                      {(props) => (
                        <Textarea
                          {...props}
                          value={description}
                          onChange={(event) => {
                            touch("description");
                            setDescription(event.target.value);
                          }}
                        />
                      )}
                    </FormField>
                    {mode === "ONLINE" ? (
                      <FormField
                        label={t("m02ClassroomsMeetingUrl")}
                        error={settingsErrors.meetingUrl}
                        show={showSetting("meetingUrl")}
                      >
                        {(props) => (
                          <UrlInput
                            {...props}
                            value={meetingUrl}
                            valid={!settingsErrors.meetingUrl}
                            onChange={(value) => {
                              touch("meetingUrl");
                              setMeetingUrl(value);
                            }}
                          />
                        )}
                      </FormField>
                    ) : (
                      <FormField
                        label={t("m02ClassroomsLocation")}
                        error={settingsErrors.location}
                        show={showSetting("location")}
                        counter={{
                          value: location.trim().length,
                          max: M02_LIMITS.locationMax,
                        }}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            value={location}
                            onChange={(event) => {
                              touch("location");
                              setLocation(event.target.value);
                            }}
                          />
                        )}
                      </FormField>
                    )}
                    <FormField
                      label={t("m02ClassroomsFee")}
                      hint={t("m02ClassroomsFeeHint")}
                      error={settingsErrors.baseFee}
                      show={showSetting("baseFee")}
                    >
                      {(props) => (
                        <MoneyInput
                          {...props}
                          value={baseFee}
                          onChange={(value) => {
                            touch("baseFee");
                            setBaseFee(value);
                          }}
                        />
                      )}
                    </FormField>
                    <fieldset className="grid gap-3 rounded-xl border p-4 sm:col-span-2">
                      <legend className="px-1 text-sm font-semibold">
                        {t("m02ClassroomsPlannedSchedule")}
                      </legend>
                      <ScheduleFields
                        value={schedule}
                        errors={settingsErrors}
                        show={showSetting}
                        onChange={(values, field) => {
                          touch(field);
                          setSchedule((current) => ({
                            ...current,
                            ...values,
                          }));
                        }}
                      />
                    </fieldset>
                    <Button
                      type="submit"
                      disabled={saving}
                      className="sm:col-span-2 sm:justify-self-end"
                    >
                      {t("m02ClassroomsSave")}
                    </Button>
                  </form>
                </DataPanel>
              )}
              <DataPanel title={t("m02ClassroomsTabSettings")}>
                {" "}
                <div className="grid gap-4 p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsCourse")}
                    </p>
                    <p>{detail.course.name}</p>
                    {detail.status === "DRAFT" && (
                      <div className="mt-2 flex gap-2">
                        <select
                          aria-label={t("m02ClassroomsCourse")}
                          value={targetCourseId}
                          onChange={(event) =>
                            setTargetCourseId(event.target.value)
                          }
                          className="min-w-0 flex-1 rounded-md border bg-background p-2 text-sm"
                        >
                          {courses.map((course) => (
                            <option key={course.id} value={course.id}>
                              {course.name}
                            </option>
                          ))}
                        </select>
                        <Button
                          variant="outline"
                          onClick={() => void changeCourse()}
                          disabled={
                            saving || targetCourseId === detail.course.id
                          }
                        >
                          {t("m02ClassroomsSave")}
                        </Button>
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsMode")}
                    </p>
                    <p>
                      {detail.mode === "ONLINE"
                        ? t("m02ClassroomsOnline")
                        : t("m02ClassroomsInPerson")}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsFee")}
                    </p>
                    <p className="tabular-nums">
                      {detail.baseFee === "0"
                        ? t("m02ClassroomsFree")
                        : `${formatMoney(detail.baseFee, locale)} ₫`}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsLocation")}
                    </p>
                    <p>{detail.location || t("m02ClassroomsNoData")}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">
                      {t("m02ClassroomsMeetingUrl")}
                    </p>
                    {detail.meetingUrl ? (
                      <a
                        href={detail.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all text-primary hover:underline"
                      >
                        {urlHost(detail.meetingUrl) ?? detail.meetingUrl}
                      </a>
                    ) : (
                      <p>{t("m02ClassroomsNoData")}</p>
                    )}
                  </div>
                  <FormField
                    label={t("m02ClassroomsCapacity")}
                    error={capacityError(String(capacity))}
                  >
                    {(props) => (
                      <div className="flex gap-2">
                        <Input
                          {...props}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={100}
                          value={Number.isNaN(capacity) ? "" : capacity}
                          onChange={(event) =>
                            setCapacity(
                              event.target.value === ""
                                ? Number.NaN
                                : Number(event.target.value),
                            )
                          }
                        />
                        <Button
                          onClick={() => void saveCapacity()}
                          disabled={
                            saving || Boolean(capacityError(String(capacity)))
                          }
                        >
                          {t("m02ClassroomsSave")}
                        </Button>
                      </div>
                    )}
                  </FormField>
                </div>
              </DataPanel>
              <DataPanel title={t("m02ClassroomsNote")}>
                <div className="grid gap-2 p-4">
                  <Textarea
                    maxLength={5000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                  <Button
                    className="justify-self-end"
                    onClick={() => void saveNote()}
                    disabled={saving}
                  >
                    {t("m02ClassroomsNoteSave")}
                  </Button>
                </div>
              </DataPanel>
              <DataPanel title={t("m02ClassroomsImage")}>
                <div className="grid gap-3 p-4">
                  {detail.imageAssetId && (
                    <MediaLink
                      assetId={detail.imageAssetId}
                      label={t("m02ClassroomsImageView")}
                    />
                  )}
                  <label className="grid gap-1 text-sm">
                    {t("m02ClassroomsImageUpload")}
                    <Input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={saving}
                      onChange={(event) =>
                        void uploadImage(event.target.files?.[0])
                      }
                    />
                  </label>
                  {(imageStatus === "UPLOADED" ||
                    imageStatus === "SCANNING") && (
                    <p role="status" className="text-sm text-muted-foreground">
                      {t("m02ClassroomsImageProcessing")}
                    </p>
                  )}
                  {imageStatus === "REJECTED" && (
                    <p role="alert" className="text-sm text-destructive">
                      {t("m02ClassroomsImageRejected")}
                    </p>
                  )}
                </div>
              </DataPanel>
              <DataPanel>
                <div className="flex flex-wrap gap-2 p-4">
                  <Button variant="outline" onClick={() => void clone()}>
                    {t("m02ClassroomsClone")}
                  </Button>
                  {detail.status === "DRAFT" && (
                    <>
                      <Button onClick={() => setConfirm("activate")}>
                        {t("m02ClassroomsActivate")}
                      </Button>
                      <Button
                        variant="destructive"
                        onClick={() => setConfirm("delete")}
                      >
                        {t("m02ClassroomsDelete")}
                      </Button>
                    </>
                  )}
                  {detail.status === "ACTIVE" && (
                    <Button
                      variant="destructive"
                      onClick={() => setConfirm("complete")}
                    >
                      {t("m02ClassroomsComplete")}
                    </Button>
                  )}
                  {detail.status === "COMPLETED" && (
                    <>
                      <Button onClick={() => setConfirm("reopen")}>
                        {t("m02ClassroomsReopen")}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setConfirm("archive")}
                      >
                        {t("m02ClassroomsArchive")}
                      </Button>
                    </>
                  )}
                  {detail.status === "ARCHIVED" && (
                    <Button
                      variant="outline"
                      onClick={() => setConfirm("restore")}
                    >
                      {t("m02ClassroomsRestore")}
                    </Button>
                  )}
                </div>
              </DataPanel>
            </div>
          )}
          {!(
            ["tong-quan", "tuyen-sinh", "hoc-vien", "cai-dat"] as string[]
          ).includes(active) && <EmptyState title={t("m02ClassroomsComing")} />}
          <ActionDialog
            open={Boolean(confirm)}
            onOpenChange={(open) => {
              if (!open) setConfirm(null);
            }}
            title={
              confirm === "activate"
                ? t("m02ClassroomsActivate")
                : confirm === "complete"
                  ? t("m02ClassroomsComplete")
                  : confirm === "reopen"
                    ? t("m02ClassroomsReopen")
                    : confirm === "archive"
                      ? t("m02ClassroomsArchive")
                      : confirm === "restore"
                        ? t("m02ClassroomsRestore")
                        : t("m02ClassroomsDelete")
            }
            description={
              confirm === "complete" ? (
                <span>
                  {t("m02ClassroomsCompleteConfirm")}
                  {preview && (
                    <span className="mt-2 block">
                      {t("m02ClassroomsPending")}: {preview.applications} ·{" "}
                      {t("m02ClassroomsInvitations")}: {preview.invitations} ·{" "}
                      {t("m02ClassroomsHolds")}: {preview.holds} ·{" "}
                      {t("m02ClassroomsTabStudents")}: {preview.memberships}
                    </span>
                  )}
                </span>
              ) : undefined
            }
            submitLabel={t("m02ClassroomsSave")}
            destructive={confirm === "complete" || confirm === "delete"}
            reason={false}
            onSubmit={async () => {
              if (!confirm) return { ok: false, code: "BAD_REQUEST" };
              const path = `/api/m02/classes/${classId}${confirm === "delete" ? "" : `/${confirm}`}`;
              const body =
                confirm === "complete"
                  ? {
                      expectedVersion: detail.version,
                      completionMode,
                      confirm: true,
                    }
                  : confirm === "reopen"
                    ? {
                        expectedVersion: detail.version,
                        membershipIds: selectedMembers,
                        reason: reopenReason,
                      }
                    : { expectedVersion: detail.version };
              const result = await apiRequest(path, {
                method: confirm === "delete" ? "DELETE" : "POST",
                body,
              });
              if (result.ok) {
                if (confirm === "delete") router.push("/giaovien/lop-hoc");
                else void load();
              }
              return result;
            }}
          >
            {confirm === "complete" && (
              <select
                aria-label={t("m02ClassroomsComplete")}
                value={completionMode}
                onChange={(event) => setCompletionMode(event.target.value)}
                className="rounded-md border bg-background p-2"
              >
                <option value="RESULTS_ONLY">
                  {t("m02ClassroomsResultsOnly")}
                </option>
                <option value="MATERIALS_AND_RESULTS">
                  {t("m02ClassroomsMaterialsResults")}
                </option>
              </select>
            )}
            {confirm === "reopen" && (
              <div className="grid gap-3">
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsReopenReason")}
                  <Input
                    value={reopenReason}
                    onChange={(event) => setReopenReason(event.target.value)}
                    required
                  />
                </label>
                <p className="text-sm">{t("m02ClassroomsTabStudents")}</p>
                {students
                  .filter((student) => student.status === "COMPLETED")
                  .map((student) => (
                    <label
                      key={student.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(student.id)}
                        onChange={(event) =>
                          setSelectedMembers((current) =>
                            event.target.checked
                              ? [...current, student.id]
                              : current.filter((id) => id !== student.id),
                          )
                        }
                      />
                      {student.code} · {student.name}
                    </label>
                  ))}
              </div>
            )}
          </ActionDialog>
        </>
      ) : null}
    </div>
  );
}
