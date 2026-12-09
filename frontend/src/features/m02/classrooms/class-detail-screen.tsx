"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { MediaLink } from "@/features/portals/shared/media-link";
import { ClassAdmissionTab } from "@/features/m02/admissions/class-admission-tab";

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
  const [expectedStart, setExpectedStart] = useState("");
  const [expectedEnd, setExpectedEnd] = useState("");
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
      setExpectedStart(result.data.expectedStart?.slice(0, 10) ?? "");
      setExpectedEnd(result.data.expectedEnd?.slice(0, 10) ?? "");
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
    setSaving(true);
    const result = await apiRequest(`/api/m02/classes/${classId}`, {
      method: "PATCH",
      body: {
        name,
        description,
        mode,
        location,
        meetingUrl: mode === "ONLINE" && meetingUrl ? meetingUrl : null,
        expectedStart: expectedStart || null,
        expectedEnd: expectedEnd || null,
        baseFee,
        timezone: detail.timezone,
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
      <Link
        href="/giaovien/lop-hoc"
        className="mb-3 inline-block text-sm text-primary hover:underline"
      >
        {t("m02ClassroomsBack")}
      </Link>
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
                <DataPanel title={t("m02ClassroomsEdit")}>
                  <form
                    onSubmit={saveSettings}
                    className="grid gap-3 p-4 sm:grid-cols-2"
                  >
                    <label className="grid gap-1 text-sm">
                      {t("m02ClassroomsClassName")}
                      <Input
                        required
                        minLength={2}
                        maxLength={150}
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t("m02ClassroomsMode")}
                      <select
                        value={mode}
                        onChange={(event) =>
                          setMode(event.target.value as typeof mode)
                        }
                        className="rounded-md border bg-background p-2"
                      >
                        <option value="ONLINE">
                          {t("m02ClassroomsOnline")}
                        </option>
                        <option value="IN_PERSON">
                          {t("m02ClassroomsInPerson")}
                        </option>
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm sm:col-span-2">
                      {t("m02ClassroomsDescription")}
                      <Textarea
                        maxLength={5000}
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                      />
                    </label>
                    {mode === "ONLINE" ? (
                      <label className="grid gap-1 text-sm">
                        {t("m02ClassroomsMeetingUrl")}
                        <Input
                          type="url"
                          value={meetingUrl}
                          onChange={(event) =>
                            setMeetingUrl(event.target.value)
                          }
                        />
                      </label>
                    ) : (
                      <label className="grid gap-1 text-sm">
                        {t("m02ClassroomsLocation")}
                        <Input
                          maxLength={300}
                          value={location}
                          onChange={(event) => setLocation(event.target.value)}
                        />
                      </label>
                    )}
                    <label className="grid gap-1 text-sm">
                      {t("m02ClassroomsFee")}
                      <Input
                        inputMode="numeric"
                        pattern="[0-9]+"
                        value={baseFee}
                        onChange={(event) => setBaseFee(event.target.value)}
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t("m02ClassroomsStart")}
                      <Input
                        type="date"
                        value={expectedStart}
                        onChange={(event) =>
                          setExpectedStart(event.target.value)
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-sm">
                      {t("m02ClassroomsEnd")}
                      <Input
                        type="date"
                        value={expectedEnd}
                        onChange={(event) => setExpectedEnd(event.target.value)}
                      />
                    </label>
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
                    <p>{detail.baseFee}</p>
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
                    <p>{detail.meetingUrl || t("m02ClassroomsNoData")}</p>
                  </div>
                  <label className="grid gap-1 text-sm">
                    {t("m02ClassroomsCapacity")}
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={capacity}
                        onChange={(event) =>
                          setCapacity(Number(event.target.value))
                        }
                      />
                      <Button
                        onClick={() => void saveCapacity()}
                        disabled={saving}
                      >
                        {t("m02ClassroomsSave")}
                      </Button>
                    </div>
                  </label>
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
