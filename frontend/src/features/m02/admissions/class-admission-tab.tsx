"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Copy, Inbox, Plus, Settings2, Trash2 } from "lucide-react";
import type { AdmissionFormConfig } from "@qllh/domain";
import {
  M02_LIMITS,
  optionalApplicationFields,
  type FeePolicy,
} from "@qllh/domain/client";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { QueryLink } from "@/features/portals/shared/query-link";
import {
  ApproveDialog,
  type ApproveTarget,
} from "./teacher/application-detail";
import { ApplicationsTable } from "./teacher/applications-table";
import { ADMISSIONS_PATH } from "./teacher/routes";
import { tabHref } from "@/features/m02/classrooms/class-detail/types";

/**
 * Điểm ghép giữa hai nhánh M02 (xem docs/02-tong-quan/m02-phan-cong.md):
 * trang chi tiết lớp (nhánh classrooms) render tab "Tuyển sinh" bằng component
 * này; nội dung thật do nhánh admissions hiện thực. Giữ nguyên chữ ký props.
 */
export type ClassAdmissionTabProps = {
  classId: string;
  /** Lớp chỉ cho phép sửa cài đặt tuyển sinh khi ACTIVE và workspace mở. */
  readOnly: boolean;
};

type Settings = {
  classCode: string;
  admissionStatus: "NOT_OPEN" | "OPEN" | "CLOSED";
  opensAt: string | null;
  closesAt: string | null;
  publicEnabled: boolean;
  seatDisplay: "EXACT" | "STATUS_ONLY";
  showFee: boolean;
  version: number;
  effective: "NOT_OPEN" | "SCHEDULED" | "OPEN" | "CLOSED";
  workspaceSlug: string;
  form: { id: string | null; version: number; config: AdmissionFormConfig };
};

/** `datetime-local` cần giờ địa phương không có múi giờ. */
function toLocalInput(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function fromLocalInput(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return text ? new Date(text).toISOString() : null;
}

/** Tải cài đặt tuyển sinh của lớp; báo lỗi một lần bằng toast. */
function useAdmissionSettings(classId: string) {
  const errorText = useErrorText();
  // Cache: quay lại tab hiện cài đặt ngay rồi làm mới ngầm.
  const query = useApiQuery<Settings>(`/api/m02/classes/${classId}/admission`);
  const failed = query.error?.code;
  useEffect(() => {
    if (failed) toast.error(errorText(failed));
    // Chỉ báo một lần mỗi lỗi; errorText đổi theo locale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);
  return {
    settings: query.data ?? null,
    reload: async () => {
      await query.refetch();
    },
  };
}

type ApplicationItem = {
  id: string;
  code: string | null;
  status: string;
  name: string;
  email: string;
  phoneE164: string;
  level: string | null;
  submittedAt: string;
  waitlistPosition: number | null;
};

const REVIEW_STATUSES = ["PENDING", "WAITLISTED"] as const;

/**
 * Tab Tuyển sinh của lớp: duyệt đơn của lớp ngay tại đây (đơn chờ duyệt /
 * danh sách chờ), kèm link đăng ký công khai để chia sẻ. Cài đặt tuyển sinh
 * và mẫu đơn nằm ở tab Cài đặt → Tuyển sinh.
 */
export function ClassAdmissionTab({
  classId,
  readOnly,
  classFee,
  onChanged,
}: ClassAdmissionTabProps & {
  classFee: { baseFee: string; feePolicy: FeePolicy };
  /** Gọi sau khi duyệt/từ chối để làm mới số liệu của lớp. */
  onChanged?: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const { settings } = useAdmissionSettings(classId);
  const [status, setStatus] =
    useState<(typeof REVIEW_STATUSES)[number]>("PENDING");
  const [approving, setApproving] = useState<ApproveTarget | null>(null);
  const list = useApiQuery<{
    items: ApplicationItem[];
    counts: Record<string, number>;
  }>(`/api/m02/applications?${new URLSearchParams({ classId, status })}`, {
    keepPrevious: true,
  });
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["admissions"], () => list.refetch());
  const reload = () => {
    void list.refetch();
    onChanged?.();
  };
  const publicUrl =
    settings && typeof window !== "undefined"
      ? `${window.location.origin}/${settings.workspaceSlug}/lop/${settings.classCode}`
      : "";
  const counts = list.data?.counts ?? {};
  const detailHref = (id: string) =>
    `${ADMISSIONS_PATH}?${new URLSearchParams({ tab: "applications", classId, status, id })}`;

  return (
    <div className="grid gap-4">
      <DataPanel
        title={t("m02AdmissionsTabApplications")}
        description={
          settings
            ? t(`m02AdmissionsEffective_${settings.effective}`)
            : undefined
        }
        actions={
          <Link
            href={`${ADMISSIONS_PATH}?${new URLSearchParams({ tab: "applications", classId })}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {t("m02AdmissionsSeeAll")}
          </Link>
        }
      >
        <nav
          aria-label={t("m02AdmissionsStatusFilter")}
          className="border-b px-4 py-3"
        >
          <ul className="flex flex-wrap gap-1.5">
            {REVIEW_STATUSES.map((value) => {
              const current = value === status;
              return (
                <li key={value}>
                  <button
                    type="button"
                    aria-pressed={current}
                    onClick={() => setStatus(value)}
                    className={cn(
                      "flex min-h-9 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      current
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {t(`m02AdmissionsStatusApplication_${value}`)}
                    <span
                      className={cn(
                        "rounded-full px-1.5 text-xs tabular-nums",
                        current ? "bg-primary-foreground/20" : "bg-muted",
                      )}
                    >
                      {counts[value] ?? 0}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        {list.data === undefined ? (
          <div className="grid gap-2 p-4">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : list.data.items.length ? (
          <ApplicationsTable
            hideClass
            onChanged={reload}
            onApprove={
              readOnly
                ? undefined
                : (row) =>
                    setApproving({
                      id: row.id,
                      name: row.name,
                      email: row.email,
                      classId,
                      classFee,
                    })
            }
            rows={list.data.items.map((row) => ({
              id: row.id,
              code: row.code,
              status: row.status,
              name: row.name,
              email: row.email,
              phone: row.phoneE164,
              level: row.level,
              classLabel: "",
              submittedAt: format.dateTime(new Date(row.submittedAt), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
              waitlistPosition: row.waitlistPosition,
              href: detailHref(row.id),
              selected: false,
            }))}
          />
        ) : (
          <EmptyState
            icon={Inbox}
            title={
              status === "PENDING"
                ? t("m02AdmissionsNoPending")
                : t("m02AdmissionsNoWaiting")
            }
            description={t("m02AdmissionsNoPendingHint")}
          />
        )}
      </DataPanel>

      <DataPanel
        title={t("m02AdmissionsPublicLink")}
        description={t("m02AdmissionsPublicLinkHint")}
        actions={
          <QueryLink
            href={tabHref("cai-dat", "tuyen-sinh")}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <Settings2 aria-hidden />
            {t("m02AdmissionsSettings")}
          </QueryLink>
        }
      >
        <div className="flex items-center gap-2 p-4">
          {settings ? (
            <>
              <Input
                readOnly
                value={publicUrl}
                aria-label={t("m02AdmissionsPublicLink")}
              />
              <Button
                variant="outline"
                size="icon"
                aria-label={t("m02AdmissionsCopy")}
                onClick={() => {
                  void navigator.clipboard.writeText(publicUrl);
                  toast.success(t("m02AdmissionsCopied"));
                }}
              >
                <Copy aria-hidden />
              </Button>
            </>
          ) : (
            <Skeleton className="h-9 w-full" />
          )}
        </div>
      </DataPanel>

      <ApproveDialog
        application={approving}
        open={approving !== null}
        onOpenChange={(value) => !value && setApproving(null)}
        onApproved={reload}
      />
    </div>
  );
}

/**
 * Cài đặt tuyển sinh (ADMISSION-001→007) và mẫu đơn đăng ký của lớp. Nằm ở
 * tab Cài đặt → Tuyển sinh; mỗi khối có nút lưu riêng.
 */
export function ClassAdmissionSettings({
  classId,
  readOnly,
}: ClassAdmissionTabProps) {
  const { settings, reload } = useAdmissionSettings(classId);
  if (!settings)
    return (
      <div className="grid gap-4">
        <Skeleton className="h-48" />
        <Skeleton className="h-64" />
      </div>
    );
  return (
    <div className="grid gap-4">
      <SettingsForm
        settings={settings}
        classId={classId}
        readOnly={readOnly}
        onSaved={reload}
      />
      <FormEditor
        classId={classId}
        initial={settings.form.config}
        version={settings.form.version}
        readOnly={readOnly}
        onSaved={reload}
      />
    </div>
  );
}

function SettingsForm({
  settings,
  classId,
  readOnly,
  onSaved,
}: {
  settings: Settings;
  classId: string;
  readOnly: boolean;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const id = useId();
  const [pending, setPending] = useState(false);
  return (
    <DataPanel
      title={t("m02AdmissionsSettings")}
      description={t(`m02AdmissionsEffective_${settings.effective}`)}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          setPending(true);
          const result = await apiRequest(
            `/api/m02/classes/${classId}/admission`,
            {
              method: "PATCH",
              body: {
                admissionStatus: form.get("admissionStatus"),
                opensAt: fromLocalInput(form.get("opensAt")),
                closesAt: fromLocalInput(form.get("closesAt")),
                publicEnabled: form.get("publicEnabled") === "on",
                seatDisplay: form.get("seatDisplay"),
                showFee: form.get("showFee") === "on",
                expectedVersion: settings.version,
              },
            },
          );
          setPending(false);
          if (!result.ok) return toast.error(errorText(result.code));
          toast.success(t("m02AdmissionsSettingsSaved"));
          await onSaved();
        }}
      >
        <fieldset disabled={readOnly || pending}>
          <FieldGroup className="gap-4 p-4">
            <Field>
              <FieldLabel htmlFor={`${id}-status`}>
                {t("m02AdmissionsAdmissionStatus")}
              </FieldLabel>
              <NativeSelect
                id={`${id}-status`}
                name="admissionStatus"
                defaultValue={settings.admissionStatus}
                className="w-full"
              >
                {(["NOT_OPEN", "OPEN", "CLOSED"] as const).map((value) => (
                  <NativeSelectOption key={value} value={value}>
                    {t(`m02AdmissionsAdmission_${value}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`${id}-opens`}>
                  {t("m02AdmissionsOpensAt")}
                </FieldLabel>
                <Input
                  id={`${id}-opens`}
                  name="opensAt"
                  type="datetime-local"
                  defaultValue={toLocalInput(settings.opensAt)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-closes`}>
                  {t("m02AdmissionsClosesAt")}
                </FieldLabel>
                <Input
                  id={`${id}-closes`}
                  name="closesAt"
                  type="datetime-local"
                  defaultValue={toLocalInput(settings.closesAt)}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor={`${id}-seats`}>
                {t("m02AdmissionsSeatDisplay")}
              </FieldLabel>
              <NativeSelect
                id={`${id}-seats`}
                name="seatDisplay"
                defaultValue={settings.seatDisplay}
                className="w-full"
              >
                <NativeSelectOption value="EXACT">
                  {t("m02AdmissionsSeatExact")}
                </NativeSelectOption>
                <NativeSelectOption value="STATUS_ONLY">
                  {t("m02AdmissionsSeatStatusOnly")}
                </NativeSelectOption>
              </NativeSelect>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="publicEnabled"
                className="size-4 accent-primary"
                defaultChecked={settings.publicEnabled}
              />
              {t("m02AdmissionsPublicEnabled")}
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="showFee"
                className="size-4 accent-primary"
                defaultChecked={settings.showFee}
              />
              {t("m02AdmissionsShowFee")}
            </label>
            {readOnly ? (
              <FieldDescription>{t("m02AdmissionsReadOnly")}</FieldDescription>
            ) : null}
            <div>
              <Button type="submit">
                {pending ? t("formSaving") : t("m02AdmissionsSave")}
              </Button>
            </div>
          </FieldGroup>
        </fieldset>
      </form>
    </DataPanel>
  );
}

function FormEditor({
  classId,
  initial,
  version,
  readOnly,
  onSaved,
}: {
  classId: string;
  initial: AdmissionFormConfig;
  version: number;
  readOnly: boolean;
  onSaved: () => Promise<void>;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [config, setConfig] = useState(initial);
  const [pending, setPending] = useState(false);
  useEffect(() => setConfig(initial), [initial]);
  const freeId = () =>
    ["q1", "q2", "q3", "q4", "q5"].find(
      (value) =>
        !config.customQuestions.some((question) => question.id === value),
    );
  return (
    <DataPanel
      title={t("m02AdmissionsFormTitle")}
      description={t("m02AdmissionsFormVersion", { version })}
    >
      <fieldset disabled={readOnly || pending} className="grid gap-4 p-4">
        <label className="grid gap-1.5">
          <span className="flex items-baseline justify-between gap-2 text-sm font-medium">
            {t("m02AdmissionsTeacherNoteLabel")}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {(config.teacherNote ?? "").length}/{M02_LIMITS.formNoteMax}
            </span>
          </span>
          <Textarea
            rows={3}
            maxLength={M02_LIMITS.formNoteMax}
            placeholder={t("m02AdmissionsTeacherNotePlaceholder")}
            value={config.teacherNote ?? ""}
            onChange={(event) =>
              setConfig({ ...config, teacherNote: event.target.value })
            }
          />
          <FieldDescription>
            {t("m02AdmissionsTeacherNoteHint")}
          </FieldDescription>
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          {optionalApplicationFields.map((field) => (
            <label key={field} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={config.fields[field] === true}
                onChange={(event) =>
                  setConfig({
                    ...config,
                    fields: { ...config.fields, [field]: event.target.checked },
                  })
                }
              />
              {t(`m02AdmissionsField_${field}`)}
            </label>
          ))}
        </div>
        <div className="grid gap-2">
          <div className="text-sm font-medium">
            {t("m02AdmissionsCustomQuestions")}
          </div>
          {config.customQuestions.map((question, index) => (
            <div key={question.id} className="flex items-center gap-2">
              <Input
                aria-label={t("m02AdmissionsQuestionLabel")}
                value={question.label}
                maxLength={200}
                onChange={(event) => {
                  const next = [...config.customQuestions];
                  next[index] = { ...question, label: event.target.value };
                  setConfig({ ...config, customQuestions: next });
                }}
              />
              <label className="flex shrink-0 items-center gap-1 text-xs">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={question.required}
                  onChange={(event) => {
                    const next = [...config.customQuestions];
                    next[index] = {
                      ...question,
                      required: event.target.checked,
                    };
                    setConfig({ ...config, customQuestions: next });
                  }}
                />
                {t("m02AdmissionsRequired")}
              </label>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t("m02AdmissionsRemoveQuestion")}
                onClick={() =>
                  setConfig({
                    ...config,
                    customQuestions: config.customQuestions.filter(
                      (_, i) => i !== index,
                    ),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          {config.customQuestions.length < 5 ? (
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const id = freeId();
                  if (id)
                    setConfig({
                      ...config,
                      customQuestions: [
                        ...config.customQuestions,
                        { id, label: "", required: false },
                      ],
                    });
                }}
              >
                <Plus aria-hidden />
                {t("m02AdmissionsAddQuestion")}
              </Button>
            </div>
          ) : null}
        </div>
        <FieldDescription>{t("m02AdmissionsFormHint")}</FieldDescription>
        <div>
          <Button
            onClick={async () => {
              setPending(true);
              const result = await apiRequest(
                `/api/m02/classes/${classId}/form-versions`,
                {
                  body: { config },
                },
              );
              setPending(false);
              if (!result.ok) return toast.error(errorText(result.code));
              toast.success(t("m02AdmissionsFormPublished"));
              await onSaved();
            }}
          >
            {t("m02AdmissionsPublishForm")}
          </Button>
        </div>
      </fieldset>
    </DataPanel>
  );
}
