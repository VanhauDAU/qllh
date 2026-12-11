"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileUp, KeyRound, Plus, Send, UserPlus, Users, X } from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import type { FeeChoice, FeePolicy } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { apiRequest, type ApiResult } from "@/lib/api-client";
import {
  FeeChoicePicker,
  hasFeeChoice,
} from "@/features/m02/tuition/fee-choice";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import {
  CredentialsResultDialog,
  type AddResultRow,
} from "@/features/m02/accounts/credentials-result-dialog";
import type { ProvisionRow } from "@/features/m02/accounts/shared";
import { parseEmailCsv } from "@/features/m03/students/csv-email";
import { InvitationExtraFields } from "./application-detail";
import {
  ExistingStudentPicker,
  useExistingStudents,
} from "./existing-students";

/** Giới hạn mỗi lần gọi API M02 (INVITATION-005); CSV dài hơn gửi theo lô. */
const BATCH = M02_LIMITS.bulkInviteMax;

/** Mỗi dòng "email" hoặc "email, họ tên". */
export function parseRecipients(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [email = "", ...rest] = line.split(/[,;\t]/);
      const name = rest.join(" ").trim();
      return { email: email.trim(), ...(name ? { name } : {}) };
    });
}

type Row = { key: number; email: string; name: string };

/** Ba cách thêm học viên vào lớp, chọn ở cùng một tầng. */
export type AddMode = "create" | "existing" | "invite";

export type AddClassOption = {
  id: string;
  label: string;
  fee: string;
  baseFee: string;
  feePolicy: FeePolicy;
};

/**
 * Danh sách người nhận: mỗi người một dòng Email + Họ tên. Dán nhiều dòng
 * "email, họ tên" vào ô Email sẽ tự tách; "Nhập từ CSV" đổ cả tệp vào đây.
 */
function RecipientRows({
  rows,
  onChange,
  onCsv,
  csvError,
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
  onCsv: (file?: File) => void;
  csvError: string;
}) {
  const t = useTranslations();
  const [pasteNote, setPasteNote] = useState("");
  const nextKey = useRef(rows.length + 1);
  const fileRef = useRef<HTMLInputElement>(null);
  const emailRefs = useRef(new Map<number, HTMLInputElement>());
  // Khóa mới luôn lớn hơn mọi khóa đang có (dòng từ CSV / thử lại mang khóa
  // riêng), tránh trùng `key` của React.
  const make = (email = "", name = "") => {
    nextKey.current = Math.max(
      nextKey.current,
      ...rows.map((row) => row.key + 1),
    );
    return { key: nextKey.current++, email, name };
  };
  const update = (key: number, patch: Partial<Row>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const add = () => {
    const row = make();
    onChange([...rows, row]);
    requestAnimationFrame(() => emailRefs.current.get(row.key)?.focus());
  };
  const paste = (key: number, text: string) => {
    const parsed = parseRecipients(text);
    if (parsed.length < 2 && !/[,;\t]/.test(text)) return false;
    const index = rows.findIndex((row) => row.key === key);
    const known = new Set(
      rows.map((row) => row.email.trim().toLowerCase()).filter(Boolean),
    );
    const fresh: Row[] = [];
    for (const item of parsed) {
      const email = item.email.toLowerCase();
      if (known.has(email)) continue;
      known.add(email);
      fresh.push(make(item.email, item.name ?? ""));
    }
    const next = [...rows];
    // Ô đang dán còn trống thì dùng luôn cho người đầu tiên.
    const replace = !rows[index]?.email.trim() && !rows[index]?.name.trim();
    next.splice(index, replace ? 1 : 0, ...fresh);
    // Không cắt bớt: danh sách dài hơn một lô sẽ được gửi theo lô (giống CSV),
    // số người hiện ở tiêu đề "… gửi theo lô 20".
    onChange(next);
    setPasteNote(
      t("m02AdmissionsPasted", {
        added: fresh.length,
        skipped: parsed.length - fresh.length,
      }),
    );
    return true;
  };

  return (
    <div className="grid gap-2">
      <ol className="grid max-h-72 gap-2 overflow-y-auto pr-1">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-start gap-2">
            <span
              aria-hidden
              className="mt-2 w-5 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
            >
              {index + 1}
            </span>
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              <Input
                ref={(node) => {
                  if (node) emailRefs.current.set(row.key, node);
                  else emailRefs.current.delete(row.key);
                }}
                type="email"
                autoComplete="off"
                required={index === 0}
                aria-label={t("m02AdmissionsRecipientEmailN", { n: index + 1 })}
                placeholder={t("m02AdmissionsRecipientEmail")}
                value={row.email}
                onChange={(event) =>
                  update(row.key, { email: event.target.value })
                }
                onPaste={(event) => {
                  if (paste(row.key, event.clipboardData.getData("text")))
                    event.preventDefault();
                }}
              />
              <Input
                autoComplete="off"
                maxLength={M02_LIMITS.applicantNameMax}
                aria-label={t("m02AdmissionsRecipientNameN", { n: index + 1 })}
                placeholder={t("m02AdmissionsRecipientNamePlaceholder")}
                value={row.name}
                onChange={(event) =>
                  update(row.key, { name: event.target.value })
                }
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="mt-0.5"
              disabled={rows.length === 1}
              aria-label={t("m02AdmissionsRemoveRecipient", { n: index + 1 })}
              onClick={() => onChange(rows.filter((r) => r.key !== row.key))}
            >
              <X aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 pl-5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={rows.length >= BATCH}
          onClick={add}
        >
          <Plus aria-hidden />
          {t("m02AdmissionsAddRecipient")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => fileRef.current?.click()}
        >
          <FileUp aria-hidden />
          {t("m02AdmissionsImportCsv")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="sr-only"
          tabIndex={-1}
          aria-label={t("m02AdmissionsImportCsv")}
          onChange={(event) => {
            onCsv(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {pasteNote ? (
        <p role="status" className="pl-7 text-xs text-muted-foreground">
          {pasteNote}
        </p>
      ) : null}
      {csvError ? (
        <p role="alert" className="pl-7 text-sm text-destructive">
          {csvError}
        </p>
      ) : null}
    </div>
  );
}

/** Thẻ chọn cách thêm: biểu tượng, tên và một dòng mô tả. */
function ModePicker({
  value,
  onChange,
  showExisting,
}: {
  value: AddMode;
  onChange: (value: AddMode) => void;
  showExisting: boolean;
}) {
  const t = useTranslations();
  const options = [
    [
      "create",
      KeyRound,
      t("m02AccountsModeCreate"),
      t("m02AccountsModeCreateHint"),
    ],
    ...(showExisting
      ? ([
          [
            "existing",
            Users,
            t("m02AdmissionsModeExisting"),
            t("m02AdmissionsModeExistingHint"),
          ],
        ] as const)
      : []),
    [
      "invite",
      Send,
      t("m02AccountsModeInvite"),
      t("m02AccountsModeInviteHint"),
    ],
  ] as const;
  return (
    <div
      role="radiogroup"
      aria-label={t("m02AdmissionsAddMode")}
      className={`grid gap-2 ${options.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
    >
      {options.map(([option, Icon, label, hint]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`grid content-start gap-1 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${value === option ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/60"}`}
        >
          <span className="flex items-center gap-2 text-sm font-medium">
            <Icon
              aria-hidden
              className={`size-4 shrink-0 ${value === option ? "text-primary" : "text-muted-foreground"}`}
            />
            {label}
          </span>
          <span className="text-xs text-muted-foreground">{hint}</span>
        </button>
      ))}
    </div>
  );
}

const emptyRows = (): Row[] => [{ key: 0, email: "", name: "" }];

/**
 * Hộp "Thêm học viên" dùng chung cho tab Học viên của lớp, trang Tuyển sinh
 * và trang Học viên. Ba cách ở cùng một tầng: tạo tài khoản mới (mặc định,
 * ADR 0009), chọn học viên đã có, hoặc gửi link mời. Mọi cách đều kết thúc ở
 * cùng một hộp kết quả (mật khẩu tạm của người vừa được tạo tài khoản).
 */
export function AddStudentsDialog({
  classes,
  defaultClassId,
  open: controlledOpen,
  onOpenChange,
  trigger = true,
  variant = "default",
  onDone,
}: {
  classes: AddClassOption[];
  defaultClassId?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** `false`: nơi gọi tự mở hộp qua `open`. */
  trigger?: boolean;
  variant?: "default" | "outline";
  onDone?: () => void;
}) {
  const t = useTranslations();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (value: boolean) => {
    setOwnOpen(value);
    onOpenChange?.(value);
  };
  const [classId, setClassId] = useState(
    defaultClassId ?? classes[0]?.id ?? "",
  );
  const [chosenMode, setMode] = useState<AddMode>("create");
  const [sendEmail, setSendEmail] = useState(true);
  const [result, setResult] = useState<{
    classId: string;
    rows: AddResultRow[];
    /** Người chưa được thêm vì một lô sau bị lỗi: gửi lại đúng họ. */
    unfinished: Row[];
    mode: AddMode;
  } | null>(null);
  const [rows, setRows] = useState<Row[]>(emptyRows);
  const [csvError, setCsvError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const existing = useExistingStudents(classId, open);
  // Đang tải hoặc lỗi vẫn giữ lựa chọn "Học viên đã có" (hiện khung chờ / lỗi
  // + thử lại); chỉ ẩn khi đã tải xong và thật sự không có ai.
  const showExisting =
    existing.students === null || existing.students.length > 0;
  const mode: AddMode =
    chosenMode === "existing" && !showExisting ? "create" : chosenMode;
  const current = classes.find((row) => row.id === classId);
  const [choice, setChoice] = useState<FeeChoice | null>(null);
  const filled = rows.filter((row) => row.email.trim()).length;
  const count = mode === "existing" ? picked.length : filled;

  const reset = () => {
    setRows(emptyRows());
    setPicked([]);
    setChoice(null);
    setSendEmail(true);
    setCsvError("");
  };

  async function readCsv(file?: File) {
    setCsvError("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 1_000_000) {
      setCsvError(t("m03StudentsCsvInvalid"));
      return;
    }
    try {
      const parsed = parseEmailCsv(await file.text());
      if (!parsed.length) {
        setCsvError(t("m03StudentsCsvEmpty"));
        return;
      }
      const kept = rows.filter((row) => row.email.trim());
      const known = new Set(kept.map((row) => row.email.trim().toLowerCase()));
      let key = Math.max(0, ...rows.map((row) => row.key)) + 1;
      setRows([
        ...kept,
        ...parsed
          .filter((item) => !known.has(item.email.toLowerCase()))
          .map((item) => ({ key: key++, email: item.email, name: item.name })),
      ]);
    } catch {
      setCsvError(t("m03StudentsCsvInvalid"));
    }
  }

  /**
   * Gửi người nhận theo lô ≤20. Lô đầu lỗi thì giữ hộp mở để sửa; lô sau lỗi
   * thì dừng: lô lỗi mang mã lỗi, các lô sau mang "Chưa xử lý" — mọi người
   * nhập vào đều có một dòng kết quả. Những người này được trả về `unfinished`
   * để thử lại (máy chủ trả ALREADY_MEMBER / INVITATION_PENDING_EXISTS nếu lô
   * lỗi thực ra đã ghi, nên gửi lại không tạo trùng).
   */
  async function sendInBatches(
    url: string,
    extra: Record<string, unknown>,
    toRow: (
      item: { email: string; outcome: string; password?: string },
      recipient: { email: string; name: string },
    ) => AddResultRow,
  ): Promise<ApiResult | { rows: AddResultRow[]; unfinished: Row[] }> {
    const recipients = rows
      .filter((row) => row.email.trim())
      .map((row) => ({
        key: row.key,
        email: row.email.trim(),
        name: row.name.trim(),
      }));
    const out: AddResultRow[] = [];
    for (let index = 0; index < recipients.length; index += BATCH) {
      const chunk = recipients.slice(index, index + BATCH);
      const response = await apiRequest<{
        results: Array<{ email: string; outcome: string; password?: string }>;
      }>(url, {
        body: {
          recipients: chunk.map((row) =>
            row.name
              ? { email: row.email, name: row.name }
              : { email: row.email },
          ),
          ...extra,
        },
      });
      if (!response.ok) {
        if (index === 0) return response;
        const rest = recipients.slice(index);
        out.push(
          ...rest.map((row, i) => ({
            name: row.name || row.email,
            email: row.email,
            outcome:
              i < chunk.length ? (response.code ?? "ERROR") : "NOT_PROCESSED",
          })),
        );
        return {
          rows: out,
          unfinished: rest.map((row) => ({
            key: row.key,
            email: row.email,
            name: row.name,
          })),
        };
      }
      const byEmail = new Map(
        chunk.map((row) => [row.email.toLowerCase(), row]),
      );
      out.push(
        ...response.data.results.map((item) =>
          toRow(
            item,
            byEmail.get(item.email.toLowerCase()) ?? {
              email: item.email,
              name: "",
            },
          ),
        ),
      );
    }
    return { rows: out, unfinished: [] };
  }

  return (
    <>
      {trigger ? (
        <Button
          variant={variant}
          size={variant === "outline" ? "sm" : "default"}
          onClick={() => setOpen(true)}
          disabled={!classes.length}
        >
          <UserPlus aria-hidden />
          {t("m02AdmissionsAddStudents")}
        </Button>
      ) : null}
      <ActionDialog
        open={open}
        onOpenChange={(value) => {
          setOpen(value);
          if (!value) reset();
        }}
        size="wide"
        title={t("m02AdmissionsAddStudents")}
        description={
          mode === "existing"
            ? t("m02AdmissionsAddExistingHint")
            : mode === "create"
              ? t("m02AccountsCreateDescription")
              : t("m02AdmissionsInviteHint")
        }
        submitLabel={
          mode === "existing"
            ? t("m02AdmissionsAddToClass", { count })
            : mode === "create"
              ? t("m02AccountsCreateSubmit", { count: Math.max(count, 1) })
              : t("m02AdmissionsSendInvitations", { count: Math.max(count, 1) })
        }
        successText={false}
        reason={false}
        onSubmit={async (form) => {
          if (mode === "existing" && !picked.length)
            return { ok: false, code: "M02_PICK_STUDENT" };
          const text = (key: string) =>
            String(form.get(key) ?? "").trim() || undefined;
          const common = {
            feeOverride: text("feeOverride") ?? null,
            feeReason: text("feeReason"),
            waitlistBypassReason: text("waitlistBypassReason"),
            ...(choice ? { feeChoice: choice } : {}),
          };
          const base = `/api/m02/classes/${encodeURIComponent(classId)}`;
          let outcome: ApiResult | { rows: AddResultRow[]; unfinished: Row[] };
          if (mode === "existing") {
            const response = await apiRequest<{
              results: { studentId: string; outcome: string }[];
            }>(`${base}/members`, {
              body: { studentIds: picked, ...common },
            });
            if (!response.ok) return response;
            const byId = new Map(
              (existing.students ?? []).map((row) => [row.id, row]),
            );
            outcome = {
              rows: response.data.results.map((item) => {
                const student = byId.get(item.studentId);
                return {
                  name: student?.name ?? item.studentId,
                  email: student?.email ?? "",
                  outcome: item.outcome,
                };
              }),
              unfinished: [],
            };
          } else if (mode === "create") {
            outcome = await sendInBatches(
              `${base}/accounts`,
              { sendEmail, ...common },
              (item, recipient) => {
                const row = item as ProvisionRow;
                return {
                  name: row.name || recipient.name || row.email,
                  email: row.email,
                  outcome: row.outcome,
                  password: row.password,
                };
              },
            );
          } else {
            outcome = await sendInBatches(
              `${base}/invitations`,
              { message: text("message"), ...common },
              (item, recipient) => ({
                name: recipient.name || item.email,
                email: item.email,
                outcome: item.outcome,
              }),
            );
          }
          if ("ok" in outcome) return outcome;
          setResult({ classId, mode, ...outcome });
          reset();
          onDone?.();
          return { ok: true, data: null };
        }}
      >
        {defaultClassId ? null : (
          <Field>
            <div className="flex items-baseline justify-between gap-2">
              <FieldLabel htmlFor="add-students-class">
                {t("m02AdmissionsClass")}
              </FieldLabel>
              {current?.fee ? (
                <span className="text-xs text-muted-foreground">
                  {t("m02AdmissionsClassFee", { fee: current.fee })}
                </span>
              ) : null}
            </div>
            <NativeSelect
              id="add-students-class"
              className="w-full"
              value={classId}
              onChange={(event) => {
                setClassId(event.target.value);
                setPicked([]);
                setChoice(null);
              }}
            >
              {classes.map((row) => (
                <NativeSelectOption key={row.id} value={row.id}>
                  {row.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </Field>
        )}
        <ModePicker
          value={mode}
          onChange={setMode}
          showExisting={showExisting}
        />
        {mode === "existing" ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 flex w-full items-baseline justify-between gap-2 text-sm font-medium">
              {t("m02AdmissionsPickStudents")}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {t("m02AdmissionsRecipientsCount", {
                  count: picked.length,
                  max: BATCH,
                })}
              </span>
            </legend>
            <ExistingStudentPicker
              state={existing}
              selected={picked}
              onChange={setPicked}
            />
          </fieldset>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-2 flex w-full items-baseline justify-between gap-2 text-sm font-medium">
              {t("m02AdmissionsRecipients")}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {filled > BATCH
                  ? t("m02AdmissionsRecipientsBatched", {
                      count: filled,
                      max: BATCH,
                    })
                  : t("m02AdmissionsRecipientsCount", {
                      count: filled,
                      max: BATCH,
                    })}
              </span>
            </legend>
            <RecipientRows
              rows={rows}
              onChange={setRows}
              onCsv={(file) => void readCsv(file)}
              csvError={csvError}
            />
            {mode === "invite" ? (
              <FieldDescription>
                {t("m02AdmissionsRecipientsHint")}
              </FieldDescription>
            ) : null}
            {mode === "create" ? (
              <label className="mt-1 flex items-start gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 size-4 accent-primary"
                  checked={sendEmail}
                  onChange={(event) => setSendEmail(event.target.checked)}
                />
                <span className="grid gap-0.5">
                  <span className="font-medium">
                    {t("m02AccountsSendEmail")}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("m02AccountsSendEmailHint")}
                  </span>
                </span>
              </label>
            ) : null}
          </fieldset>
        )}
        {current && hasFeeChoice(current.feePolicy) ? (
          <Field>
            <FieldLabel htmlFor="add-students-fee-choice">
              {t("m02TuitionChoiceLabel")}
            </FieldLabel>
            <FeeChoicePicker
              id="add-students-fee-choice"
              className="w-full"
              policy={current.feePolicy}
              baseFee={current.baseFee}
              value={choice}
              onChange={setChoice}
            />
            <FieldDescription>{t("m02TuitionChoiceHint")}</FieldDescription>
          </Field>
        ) : null}
        <InvitationExtraFields key={mode} withMessage={mode === "invite"} />
      </ActionDialog>
      <CredentialsResultDialog
        classId={result?.classId ?? classId}
        rows={result?.rows ?? null}
        onClose={() => setResult(null)}
        unfinished={result?.unfinished.length ?? 0}
        onRetryUnfinished={() => {
          if (!result) return;
          // Mở lại hộp "Thêm học viên" với đúng những người chưa xong.
          setClassId(result.classId);
          setMode(result.mode);
          setRows(result.unfinished);
          setResult(null);
          setOpen(true);
        }}
      />
    </>
  );
}
