"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FileUp, MailPlus } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import {
  EmailModePicker,
  type EmailMode,
} from "@/features/m02/admissions/teacher/invite-dialog";
import { CredentialsResultDialog } from "@/features/m02/accounts/credentials-result-dialog";
import type { ProvisionRow } from "@/features/m02/accounts/shared";
import { parseEmailCsv } from "./csv-email";

const BATCH = 20;

/**
 * Thêm học viên từ tệp CSV (cột email, tên): đọc trong trình duyệt, xem trước
 * rồi theo lô 20 (giới hạn API M02) tạo tài khoản với mật khẩu tạm và thêm
 * vào lớp ngay (ADR 0009, mặc định) hoặc chỉ gửi lời mời.
 */
export function ImportCsvDialog({
  classes,
}: {
  classes: { id: string; label: string }[];
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const ids = { file: useId(), klass: useId() };
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<{ email: string; name: string }[]>([]);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<EmailMode>("create");
  const [sendEmail, setSendEmail] = useState(true);
  const [created, setCreated] = useState<{
    classId: string;
    rows: ProvisionRow[];
  } | null>(null);

  function reset(value: boolean) {
    setOpen(value);
    if (!value) {
      setRows([]);
      setError("");
      setMode("create");
      setSendEmail(true);
    }
  }

  async function readFile(file?: File) {
    setRows([]);
    setError("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") || file.size > 1_000_000) {
      setError(t("m03StudentsCsvInvalid"));
      return;
    }
    try {
      const parsed = parseEmailCsv(await file.text());
      if (!parsed.length) setError(t("m03StudentsCsvEmpty"));
      setRows(parsed);
    } catch {
      setError(t("m03StudentsCsvInvalid"));
    }
  }

  async function send() {
    setBusy(true);
    let sent = 0;
    const results: ProvisionRow[] = [];
    for (let index = 0; index < rows.length; index += BATCH) {
      const recipients = rows
        .slice(index, index + BATCH)
        .map((row) => (row.name ? row : { email: row.email }));
      const result =
        mode === "create"
          ? await apiRequest<{ results: ProvisionRow[] }>(
              `/api/m02/classes/${classId}/accounts`,
              { body: { recipients, sendEmail } },
            )
          : await apiRequest(`/api/m02/classes/${classId}/invitations`, {
              body: { recipients },
            });
      if (result.ok && mode === "create")
        results.push(...(result.data as { results: ProvisionRow[] }).results);
      if (!result.ok) {
        setBusy(false);
        if (results.length) setCreated({ classId, rows: results });
        toast.error(
          t("m03StudentsInvitePartial", {
            sent,
            total: rows.length,
            error: errorText(result.code),
          }),
        );
        router.refresh();
        return;
      }
      sent += Math.min(BATCH, rows.length - index);
    }
    setBusy(false);
    if (mode === "create") {
      toast.success(t("m02AccountsCreated"));
      setCreated({ classId, rows: results });
    } else toast.success(t("m03StudentsInvitedCount", { count: sent }));
    reset(false);
    router.refresh();
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={!classes.length}>
        <MailPlus aria-hidden />
        {t("m03StudentsImport")}
      </Button>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent
          closeLabel={t("modalClose")}
          className="max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-xl"
        >
          <DialogHeader>
            <DialogTitle>{t("m03StudentsImport")}</DialogTitle>
            <DialogDescription>{t("m03StudentsImportHelp")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field>
              <FieldLabel htmlFor={ids.klass}>
                {t("m03StudentsInviteClass")}
              </FieldLabel>
              <NativeSelect
                id={ids.klass}
                value={classId}
                onChange={(event) => setClassId(event.target.value)}
              >
                {classes.map((item) => (
                  <NativeSelectOption key={item.id} value={item.id}>
                    {item.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <EmailModePicker value={mode} onChange={setMode} />
            {mode === "create" ? (
              <label className="flex items-start gap-3 rounded-xl border bg-muted/30 p-3 text-sm">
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
            <Field>
              <FieldLabel htmlFor={ids.file}>
                {t("m03StudentsCsvFile")}
              </FieldLabel>
              <Input
                id={ids.file}
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => void readFile(event.target.files?.[0])}
              />
              <FieldDescription>{t("m03StudentsCsvFormat")}</FieldDescription>
            </Field>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {rows.length ? (
              <section className="grid gap-2">
                <h3 className="flex items-center gap-2 text-sm font-medium">
                  <FileUp aria-hidden className="size-4 text-primary" />
                  {t("m03StudentsCsvPreview", { count: rows.length })}
                </h3>
                <ol className="max-h-56 divide-y overflow-y-auto rounded-lg border text-sm">
                  {rows.map((row) => (
                    <li
                      key={row.email}
                      className="flex justify-between gap-3 px-3 py-1.5"
                    >
                      <span className="truncate">{row.email}</span>
                      <span className="truncate text-muted-foreground">
                        {row.name}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
          </div>
          <DialogFooter className="-mx-5 -mb-5 px-5">
            <DialogClose render={<Button type="button" variant="outline" />}>
              {t("actionCancel")}
            </DialogClose>
            <Button
              disabled={busy || !rows.length || !classId}
              onClick={() => void send()}
            >
              {busy
                ? t("formSaving")
                : mode === "create"
                  ? t("m02AccountsCreateSubmit", { count: rows.length })
                  : t("m03StudentsInviteCount", { count: rows.length })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CredentialsResultDialog
        classId={created?.classId ?? classId}
        rows={created?.rows ?? null}
        onClose={() => setCreated(null)}
      />
    </>
  );
}
