"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { ClassAdmissionTab } from "@/features/m02/admissions/class-admission-tab";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import { InviteDialog } from "@/features/m02/admissions/teacher/invite-dialog";
import { ClassAttendanceTab } from "@/features/m03/attendance/class-attendance-tab";
import { ACTION_LABEL, ClassHero } from "./class-detail/class-hero";
import { OverviewTab } from "./class-detail/overview-tab";
import { SettingsTab } from "./class-detail/settings-tab";
import {
  ComingTab,
  ScheduleTab,
  StudentsTab,
} from "./class-detail/simple-tabs";
import {
  CLASS_TABS,
  type ClassDetail,
  type ClassStats,
  type ClassStudent,
  type LifecycleAction,
} from "./class-detail/types";

type CompletionPreview = {
  applications: number;
  invitations: number;
  holds: number;
  memberships: number;
  /** Cảnh báo không chặn từ registry hiệu ứng (vd. `m03.schedule`). */
  warnings?: Record<string, number>;
};

const ACTION_HINT: Record<LifecycleAction, string> = {
  activate: "m02ClassroomsActivateHint",
  complete: "m02ClassroomsCompleteConfirm",
  reopen: "m02ClassroomsReopenHint",
  archive: "m02ClassroomsArchiveHint",
  restore: "m02ClassroomsRestoreHint",
  delete: "m02ClassroomsDeleteHint",
};

/**
 * Chi tiết lớp: đầu trang (thông tin nhanh + một hành động chính), 11 tab
 * (CLASS-033), mỗi tab một mục đích. Mẫu chuẩn cho các trang chi tiết khác.
 */
export function ClassDetailScreen({
  classId,
  tab,
  section,
}: {
  classId: string;
  tab?: string;
  section?: string;
}) {
  const t = useTranslations();
  const feeText = useFeeText();
  const errorText = useErrorText();
  const router = useRouter();
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [stats, setStats] = useState<ClassStats | null>(null);
  const [students, setStudents] = useState<ClassStudent[] | null>(null);
  const [courses, setCourses] = useState<
    Array<{ id: string; name: string; status: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<LifecycleAction | null>(null);
  const [preview, setPreview] = useState<CompletionPreview | null>(null);
  const [completionMode, setCompletionMode] = useState("RESULTS_ONLY");
  const [reopenReason, setReopenReason] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);

  const tabs = CLASS_TABS.map((item) => ({
    id: item.id,
    label: t(item.label),
    icon: item.icon,
    badge: "coming" in item ? t("m02ClassroomsComing") : undefined,
  }));
  const active = pickTab(tabs, tab);
  const activeTab = CLASS_TABS.find((item) => item.id === active)!;

  const load = useCallback(async () => {
    const result = await apiRequest<ClassDetail>(
      `/api/m02/classes/${encodeURIComponent(classId)}`,
    );
    if (result.ok) {
      setDetail(result.data);
      setError(null);
    } else setError(result.code);
    setLoading(false);
  }, [classId]);
  const loadStats = useCallback(async () => {
    const result = await apiRequest<ClassStats>(
      `/api/m02/classes/${encodeURIComponent(classId)}/stats`,
    );
    if (result.ok) setStats(result.data);
  }, [classId]);
  useEffect(() => {
    void load();
  }, [load]);
  const loadStudents = useCallback(
    () =>
      apiRequest<ClassStudent[]>(
        `/api/m02/classes/${encodeURIComponent(classId)}/students`,
      ).then((result) => {
        if (result.ok) setStudents(result.data);
      }),
    [classId],
  );
  useEffect(() => {
    if (active === "tong-quan") void loadStats();
    if (active === "hoc-vien" || confirm === "reopen") void loadStudents();
  }, [active, confirm, loadStats, loadStudents]);
  useEffect(() => {
    if (active !== "cai-dat" || detail?.status !== "DRAFT") return;
    void apiRequest<{
      items: Array<{ id: string; name: string; status: string }>;
    }>("/api/m02/courses?status=ACTIVE&limit=100").then((result) => {
      if (result.ok) setCourses(result.data.items);
    });
  }, [active, detail?.status]);
  useEffect(() => {
    if (confirm !== "complete") return;
    void apiRequest<CompletionPreview>(
      `/api/m02/classes/${encodeURIComponent(classId)}/completion-preview`,
    ).then((result) => {
      if (result.ok) setPreview(result.data);
    });
    return () => setPreview(null);
  }, [confirm, classId]);

  async function clone() {
    if (!detail) return;
    const result = await apiRequest<{ id: string }>(
      `/api/m02/classes/${encodeURIComponent(classId)}/clone`,
      { method: "POST", body: { expectedVersion: detail.version } },
    );
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    router.push(`/giaovien/lop-hoc/${encodeURIComponent(result.data.id)}`);
  }

  const back = (
    <BackButton
      fallbackHref="/giaovien/lop-hoc"
      fallbackLabel={t("m02ClassroomsClassesTitle")}
    />
  );
  if (loading)
    return (
      <div>
        {back}
        <MascotLoader
          active
          layout="page"
          message={t("m02ClassroomsLoadingClass")}
        />
      </div>
    );
  if (error || !detail)
    return (
      <div>
        {back}
        <MascotNotice
          variant="error"
          title={errorText(error ?? "NOT_FOUND")}
          action={
            <Button onClick={() => void load()}>
              {t("m02ClassroomsRetry")}
            </Button>
          }
        />
      </div>
    );

  return (
    <div>
      {back}
      <ClassHero
        detail={detail}
        onAction={setConfirm}
        onClone={() => void clone()}
      />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m02ClassroomsClassesTitle")}
        variant="pills"
      />

      {active === "tong-quan" && (
        <OverviewTab detail={detail} stats={stats} onAction={setConfirm} />
      )}
      {active === "tuyen-sinh" && (
        <ClassAdmissionTab
          classId={classId}
          readOnly={detail.status !== "ACTIVE"}
        />
      )}
      {active === "hoc-vien" && (
        <StudentsTab
          classId={classId}
          students={students}
          addAction={
            detail.status === "ACTIVE" ? (
              <InviteDialog
                classes={[
                  {
                    id: classId,
                    label: `${detail.code} · ${detail.name}`,
                    fee: feeText(
                      detail.baseFee,
                      detail.feeUnit,
                      detail.feePackageSessions,
                    ),
                  },
                ]}
                defaultClassId={classId}
                variant="outline"
                onDone={loadStudents}
              />
            ) : null
          }
        />
      )}
      {active === "lich-hoc" && <ScheduleTab detail={detail} />}
      {active === "diem-danh" && (
        <ClassAttendanceTab
          classId={classId}
          readOnly={detail.status !== "ACTIVE"}
        />
      )}
      {active === "cai-dat" && (
        <SettingsTab
          key={`${detail.version}:${detail.note?.version ?? 0}`}
          detail={detail}
          courses={courses}
          section={section}
          onSaved={() => void load()}
        />
      )}
      {"coming" in activeTab && <ComingTab description={t(activeTab.coming)} />}

      <ActionDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm ? t(ACTION_LABEL[confirm]) : ""}
        description={
          confirm ? (
            <span>
              {t(ACTION_HINT[confirm])}
              {confirm === "complete" && preview && (
                <span className="mt-2 block">
                  {t("m02ClassroomsPending")}: {preview.applications} ·{" "}
                  {t("m02ClassroomsInvitations")}: {preview.invitations} ·{" "}
                  {t("m02ClassroomsHolds")}: {preview.holds} ·{" "}
                  {t("m02ClassroomsTabStudents")}: {preview.memberships}
                </span>
              )}
              {confirm === "complete" && preview ? (
                <CompletionWarnings warnings={preview.warnings} />
              ) : null}
            </span>
          ) : undefined
        }
        submitLabel={confirm ? t(ACTION_LABEL[confirm]) : ""}
        destructive={confirm === "complete" || confirm === "delete"}
        reason={false}
        onSubmit={async () => {
          if (!confirm) return { ok: false, code: "BAD_REQUEST" };
          const base = `/api/m02/classes/${encodeURIComponent(classId)}`;
          const path = confirm === "delete" ? base : `${base}/${confirm}`;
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
            else {
              void load();
              void loadStats();
            }
          }
          return result;
        }}
      >
        {confirm === "complete" && (
          <NativeSelect
            aria-label={t("m02ClassroomsComplete")}
            className="w-full"
            value={completionMode}
            onChange={(event) => setCompletionMode(event.target.value)}
          >
            <NativeSelectOption value="RESULTS_ONLY">
              {t("m02ClassroomsResultsOnly")}
            </NativeSelectOption>
            <NativeSelectOption value="MATERIALS_AND_RESULTS">
              {t("m02ClassroomsMaterialsResults")}
            </NativeSelectOption>
          </NativeSelect>
        )}
        {confirm === "reopen" && (
          <div className="grid gap-3">
            <label className="grid gap-1.5 text-sm font-medium">
              {t("m02ClassroomsReopenReason")}
              <Input
                value={reopenReason}
                onChange={(event) => setReopenReason(event.target.value)}
                required
              />
            </label>
            {(students ?? []).some(
              (student) => student.status === "COMPLETED",
            ) && (
              <fieldset className="grid gap-2 rounded-lg border p-3">
                <legend className="px-1 text-sm font-medium">
                  {t("m02ClassroomsTabStudents")}
                </legend>
                {(students ?? [])
                  .filter((student) => student.status === "COMPLETED")
                  .map((student) => (
                    <label
                      key={student.id}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={selectedMembers.includes(student.id)}
                        onChange={(event) =>
                          setSelectedMembers((current) =>
                            event.target.checked
                              ? [...current, student.id]
                              : current.filter((id) => id !== student.id),
                          )
                        }
                      />
                      <span className="font-mono text-xs">{student.code}</span>
                      {student.name}
                    </label>
                  ))}
              </fieldset>
            )}
          </div>
        )}
      </ActionDialog>
    </div>
  );
}

/** Cảnh báo không chặn khi kết thúc lớp; chỉ hiện khóa có chuỗi dịch và > 0. */
function CompletionWarnings({
  warnings,
}: {
  warnings?: Record<string, number>;
}) {
  const t = useTranslations();
  const items = Object.entries(warnings ?? {}).filter(
    ([key, count]) => count > 0 && t.has(`m03CompletionWarn_${key}`),
  );
  if (!items.length) return null;
  return (
    // Nằm trong DialogDescription (<p>) nên dùng span + role thay cho ul/li.
    <span
      role="list"
      className="mt-3 grid gap-1.5 rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-200"
    >
      {items.map(([key, count]) => (
        <span
          role="listitem"
          key={key}
          className="flex items-start gap-2 text-sm"
        >
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{t(`m03CompletionWarn_${key}`, { count })}</span>
        </span>
      ))}
    </span>
  );
}
