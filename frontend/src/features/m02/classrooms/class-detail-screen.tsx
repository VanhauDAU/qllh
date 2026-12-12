"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useReplaceLegacyTab } from "@/features/portals/shared/query-link";
import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { classAllows } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { ClassAdmissionTab } from "@/features/m02/admissions/class-admission-tab";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import { AddStudentsDialog } from "@/features/m02/admissions/teacher/add-students-dialog";
import {
  accountsBase,
  type ClassCredentialRow,
} from "@/features/m02/accounts/shared";
import { ClassAttendanceTab } from "@/features/m03/attendance/class-attendance-tab";
import { ClassFeedbackTab } from "@/features/m04/feedback/class-feedback-tab";
import { ClassProgramTab } from "@/features/m04/program/class-program-tab";
import { ClassAssignmentsTab } from "@/features/m05/assignments/class-assignments-tab";
import { ACTION_LABEL, ClassHero } from "./class-detail/class-hero";
import { OverviewTab } from "./class-detail/overview-tab";
import { SettingsTab } from "./class-detail/settings-tab";
import { ComingTab, ScheduleTab } from "./class-detail/simple-tabs";
import { StudentsTab } from "./class-detail/students-tab";
import {
  CLASS_TABS,
  LEGACY_CLASS_TABS,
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
 * Tab (`?tab=`) và mục cài đặt (`?muc=`) đọc từ URL phía client: đổi tab tức
 * thì, không gọi lại máy chủ; dữ liệu cache theo URL API nên quay lại tab cũ
 * hiện ngay.
 */
export function ClassDetailScreen({ classId }: { classId: string }) {
  const t = useTranslations();
  const feeText = useFeeText();
  const errorText = useErrorText();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") ?? undefined;
  const tab = (rawTab && LEGACY_CLASS_TABS[rawTab]) || rawTab;
  // Q09 (ADR 0013): `?tab=tai-lieu`, `?tab=nhat-ky` → đổi luôn URL sang tab mới.
  useReplaceLegacyTab(LEGACY_CLASS_TABS);
  const section = searchParams.get("muc") ?? undefined;
  const [confirm, setConfirm] = useState<LifecycleAction | null>(null);
  const [preview, setPreview] = useState<CompletionPreview | null>(null);
  const [completionMode, setCompletionMode] = useState("RESULTS_ONLY");
  const [reopenReason, setReopenReason] = useState("");
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  const tabs = CLASS_TABS.map((item) => ({
    id: item.id,
    label: t(item.label),
    icon: item.icon,
    badge:
      "coming" in item || item.id === "bai-tap"
        ? t("m02ClassroomsComing")
        : undefined,
  }));
  const active = pickTab(tabs, tab);
  const activeTab = CLASS_TABS.find((item) => item.id === active)!;

  const base = `/api/m02/classes/${encodeURIComponent(classId)}`;
  const detailQuery = useApiQuery<ClassDetail>(base);
  const detail = detailQuery.data ?? null;
  const statsQuery = useApiQuery<ClassStats>(
    active === "tong-quan" ? `${base}/stats` : null,
  );
  const stats = statsQuery.data ?? null;
  const studentsQuery = useApiQuery<ClassStudent[]>(
    active === "hoc-vien" || confirm === "reopen" ? `${base}/students` : null,
  );
  const students = studentsQuery.data ?? null;
  // Tài khoản giáo viên đã cấp (ADR 0009): chứa mật khẩu tạm nên không cache.
  const accountsQuery = useApiQuery<{ rows: ClassCredentialRow[] }>(
    active === "hoc-vien" ? accountsBase(classId) : null,
    { cacheMs: 0 },
  );
  const coursesQuery = useApiQuery<{
    items: Array<{ id: string; name: string; status: string }>;
  }>(
    active === "cai-dat" && detail?.status === "DRAFT"
      ? "/api/m02/courses?status=ACTIVE&limit=100"
      : null,
  );
  const courses = coursesQuery.data?.items ?? [];
  const load = () => detailQuery.refetch();
  const loadStats = () => statsQuery.refetch();
  const loadStudents = () => {
    void studentsQuery.refetch();
    void accountsQuery.refetch();
  };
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
  if (detailQuery.isPending)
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
  if (!detail)
    return (
      <div>
        {back}
        <MascotNotice
          variant="error"
          title={errorText(detailQuery.error?.code ?? "NOT_FOUND")}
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
        shallow
      />

      {active === "tong-quan" && (
        <OverviewTab detail={detail} stats={stats} onAction={setConfirm} />
      )}
      {active === "tuyen-sinh" && (
        <ClassAdmissionTab
          classId={classId}
          readOnly={detail.status !== "ACTIVE"}
          classFee={{
            baseFee: detail.baseFee,
            feePolicy: detail.feePolicy,
          }}
          onChanged={() => void load()}
        />
      )}
      {active === "hoc-vien" && (
        <StudentsTab
          classId={classId}
          students={students}
          accounts={accountsQuery.data?.rows ?? null}
          readOnly={detail.status !== "ACTIVE"}
          onAdd={detail.status === "ACTIVE" ? () => setAdding(true) : undefined}
          onChanged={loadStudents}
        />
      )}
      {detail.status === "ACTIVE" ? (
        <AddStudentsDialog
          classes={[
            {
              id: classId,
              label: `${detail.code} · ${detail.name}`,
              fee: feeText(detail.baseFee, detail.feeUnit),
              baseFee: detail.baseFee,
              feePolicy: detail.feePolicy,
            },
          ]}
          defaultClassId={classId}
          open={adding}
          onOpenChange={setAdding}
          trigger={false}
          onDone={loadStudents}
        />
      ) : null}
      {active === "lich-hoc" && <ScheduleTab detail={detail} />}
      {active === "diem-danh" && (
        // Quyền theo trạng thái lớp: một nguồn chung với service
        // (`@qllh/domain` class-access-rules) — lớp đã kết thúc vẫn ghi được
        // điểm danh/nhận xét (kèm lý do chuẩn), giống nhau ở mọi tab.
        <ClassAttendanceTab
          classId={classId}
          readOnly={!classAllows("attendance", detail.status)}
        />
      )}
      {active === "nhan-xet" && (
        <ClassFeedbackTab
          classId={classId}
          readOnly={!classAllows("feedback", detail.status)}
        />
      )}
      {active === "chuong-trinh" && (
        <ClassProgramTab
          classId={classId}
          readOnly={detail.status === "ARCHIVED"}
        />
      )}
      {active === "bai-tap" && (
        <ClassAssignmentsTab
          classId={classId}
          readOnly={!classAllows("assignments", detail.status)}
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
          } else {
            // Lỗi (thường là STALE_VERSION do lớp vừa đổi ở nơi khác): tải lại
            // để hộp xác nhận dùng version/trạng thái mới, bấm lại là được,
            // không phải F5.
            void load();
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
