"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, Mail, Plus, Send, UserPlus, Users, X } from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import type { FeeChoice, FeePolicy } from "@qllh/domain/client";
import { apiRequest } from "@/lib/api-client";
import {
  FeeChoicePicker,
  hasFeeChoice,
} from "@/features/m02/tuition/fee-choice";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { CredentialsResultDialog } from "@/features/m02/accounts/credentials-result-dialog";
import type { ProvisionRow } from "@/features/m02/accounts/shared";
import { InvitationExtraFields } from "./application-detail";
import { useBulkSummary } from "./bulk-summary";
import {
  ExistingStudentPicker,
  useExistingStudents,
} from "./existing-students";

const MAX = M02_LIMITS.bulkInviteMax;

/** Mỗi dòng "email" hoặc "email, họ tên"; tối đa 20 dòng (INVITATION-005). */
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

/**
 * Danh sách người được mời: mỗi người một dòng Email + Họ tên để thấy rõ tên
 * sẽ dùng trong lời mời. Dán nhiều dòng "email, họ tên" vào ô Email sẽ tự
 * tách thành nhiều người.
 */
function RecipientRows({
  rows,
  onChange,
}: {
  rows: Row[];
  onChange: (rows: Row[]) => void;
}) {
  const t = useTranslations();
  const nextKey = useRef(rows.length + 1);
  const emailRefs = useRef(new Map<number, HTMLInputElement>());
  const make = (email = "", name = "") => ({
    key: nextKey.current++,
    email,
    name,
  });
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
    const fresh = parsed
      .filter((item) => !known.has(item.email.toLowerCase()))
      .map((item) => make(item.email, item.name ?? ""));
    const next = [...rows];
    // Ô đang dán còn trống thì dùng luôn cho người đầu tiên.
    const replace = !rows[index]?.email.trim() && !rows[index]?.name.trim();
    next.splice(index, replace ? 1 : 0, ...fresh);
    onChange(next.slice(0, MAX));
    return true;
  };

  return (
    <div className="grid gap-2">
      <ol className="grid gap-2">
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-7">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2"
          disabled={rows.length >= MAX}
          onClick={add}
        >
          <Plus aria-hidden />
          {t("m02AdmissionsAddRecipient")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {t("m02AdmissionsPasteTip")}
        </span>
      </div>
    </div>
  );
}

type Mode = "existing" | "email";
/** Người mới: tạo tài khoản ngay (ADR 0009, mặc định) hoặc chỉ gửi lời mời. */
export type EmailMode = "create" | "invite";

/** Hai lựa chọn cho người mới, dạng thẻ có mô tả ngắn. */
export function EmailModePicker({
  value,
  onChange,
}: {
  value: EmailMode;
  onChange: (value: EmailMode) => void;
}) {
  const t = useTranslations();
  const options = [
    [
      "create",
      KeyRound,
      t("m02AccountsModeCreate"),
      t("m02AccountsModeCreateHint"),
    ],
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
      className="grid gap-2 sm:grid-cols-2"
    >
      {options.map(([option, Icon, label, hint]) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${value === option ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/60"}`}
        >
          <span
            aria-hidden
            className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg ${value === option ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
          >
            <Icon className="size-4" />
          </span>
          <span className="grid gap-0.5">
            <span className="text-sm font-medium">{label}</span>
            <span className="text-xs text-muted-foreground">{hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Thêm học viên vào lớp: chọn học viên đã có (vào lớp ngay, không cần nhận lời)
 * hoặc mời người mới qua email (tạo tài khoản là vào lớp luôn).
 */
export function InviteDialog({
  classes,
  defaultClassId,
  variant = "default",
  onDone,
}: {
  classes: {
    id: string;
    label: string;
    fee: string;
    baseFee: string;
    feePolicy: FeePolicy;
  }[];
  defaultClassId?: string;
  variant?: "default" | "outline";
  onDone?: () => void;
}) {
  const t = useTranslations();
  const summary = useBulkSummary();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(
    defaultClassId ?? classes[0]?.id ?? "",
  );
  const [chosenMode, setMode] = useState<Mode>("existing");
  const [emailMode, setEmailMode] = useState<EmailMode>("create");
  const [sendEmail, setSendEmail] = useState(true);
  const [created, setCreated] = useState<ProvisionRow[] | null>(null);
  const [rows, setRows] = useState<Row[]>([{ key: 0, email: "", name: "" }]);
  const [picked, setPicked] = useState<string[]>([]);
  const existing = useExistingStudents(classId, open);
  // Chưa có học viên nào trong workspace thì chỉ còn cách mời qua email.
  const mode: Mode = existing?.length === 0 ? "email" : chosenMode;
  const current = classes.find((row) => row.id === classId);
  const fee = current?.fee;
  const [choice, setChoice] = useState<FeeChoice | null>(null);
  const filled = rows.filter((row) => row.email.trim()).length;
  const creating = mode === "email" && emailMode === "create";
  const reset = () => {
    setRows([{ key: 0, email: "", name: "" }]);
    setPicked([]);
    setChoice(null);
    setSendEmail(true);
  };
  return (
    <>
      <Button
        variant={variant}
        size={variant === "outline" ? "sm" : "default"}
        onClick={() => setOpen(true)}
        disabled={!classes.length}
      >
        <UserPlus aria-hidden />
        {t("m02AdmissionsAddStudents")}
      </Button>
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
            : creating
              ? t("m02AccountsCreateDescription")
              : t("m02AdmissionsInviteHint")
        }
        submitLabel={
          mode === "existing"
            ? t("m02AdmissionsAddToClass", { count: picked.length })
            : creating
              ? t("m02AccountsCreateSubmit", { count: Math.max(filled, 1) })
              : filled > 1
                ? t("m02AdmissionsSendInvitations", { count: filled })
                : t("m02AdmissionsSendInvitation")
        }
        successText={
          mode === "existing"
            ? t("m02AdmissionsAddedToClass")
            : creating
              ? t("m02AccountsCreated")
              : t("m02AdmissionsInvitationSent")
        }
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
          const recipients = rows
            .filter((row) => row.email.trim())
            .map((row) => ({
              email: row.email.trim(),
              ...(row.name.trim() ? { name: row.name.trim() } : {}),
            }));
          if (creating) {
            const result = await apiRequest<{ results: ProvisionRow[] }>(
              `/api/m02/classes/${classId}/accounts`,
              { body: { recipients, sendEmail, ...common } },
            );
            if (result.ok) {
              setCreated(result.data.results);
              reset();
              onDone?.();
            }
            return result;
          }
          const result =
            mode === "existing"
              ? await apiRequest<{ results: { outcome: string }[] }>(
                  `/api/m02/classes/${classId}/members`,
                  { body: { studentIds: picked, ...common } },
                )
              : await apiRequest<{ results: { outcome: string }[] }>(
                  `/api/m02/classes/${classId}/invitations`,
                  {
                    body: {
                      recipients,
                      message: text("message"),
                      ...common,
                    },
                  },
                );
          if (result.ok && result.data.results.length > 1)
            summary(result.data.results);
          if (result.ok) {
            reset();
            onDone?.();
          }
          return result;
        }}
      >
        {defaultClassId ? null : (
          <Field>
            <div className="flex items-baseline justify-between gap-2">
              <FieldLabel htmlFor="invite-class">
                {t("m02AdmissionsClass")}
              </FieldLabel>
              {fee ? (
                <span className="text-xs text-muted-foreground">
                  {t("m02AdmissionsClassFee", { fee })}
                </span>
              ) : null}
            </div>
            <NativeSelect
              id="invite-class"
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
        {existing?.length === 0 ? null : (
          <div
            role="radiogroup"
            aria-label={t("m02AdmissionsAddMode")}
            className="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1"
          >
            {(
              [
                ["existing", Users, t("m02AdmissionsModeExisting")],
                ["email", Mail, t("m02AdmissionsModeEmail")],
              ] as const
            ).map(([value, Icon, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${mode === value ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
              >
                <Icon aria-hidden className="size-4" />
                {label}
              </button>
            ))}
          </div>
        )}
        {mode === "existing" ? (
          <fieldset className="grid gap-2">
            <legend className="mb-2 flex w-full items-baseline justify-between gap-2 text-sm font-medium">
              {t("m02AdmissionsPickStudents")}
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {t("m02AdmissionsRecipientsCount", {
                  count: picked.length,
                  max: MAX,
                })}
              </span>
            </legend>
            <ExistingStudentPicker
              students={existing}
              selected={picked}
              onChange={setPicked}
            />
          </fieldset>
        ) : (
          <>
            <EmailModePicker value={emailMode} onChange={setEmailMode} />
            <fieldset className="grid gap-2">
              <legend className="mb-2 flex w-full items-baseline justify-between gap-2 text-sm font-medium">
                {t("m02AdmissionsRecipients")}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">
                  {t("m02AdmissionsRecipientsCount", {
                    count: filled,
                    max: MAX,
                  })}
                </span>
              </legend>
              <RecipientRows rows={rows} onChange={setRows} />
              <FieldDescription>
                {t("m02AdmissionsRecipientsHint")}
              </FieldDescription>
              {creating ? (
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
          </>
        )}
        {current && hasFeeChoice(current.feePolicy) ? (
          <Field>
            <FieldLabel htmlFor="invite-fee-choice">
              {t("m02TuitionChoiceLabel")}
            </FieldLabel>
            <FeeChoicePicker
              id="invite-fee-choice"
              className="w-full"
              policy={current.feePolicy}
              baseFee={current.baseFee}
              value={choice}
              onChange={setChoice}
            />
            <FieldDescription>{t("m02TuitionChoiceHint")}</FieldDescription>
          </Field>
        ) : null}
        <InvitationExtraFields
          key={`${mode}-${emailMode}`}
          withMessage={mode === "email" && !creating}
        />
      </ActionDialog>
      <CredentialsResultDialog
        classId={classId}
        rows={created}
        onClose={() => setCreated(null)}
      />
    </>
  );
}
