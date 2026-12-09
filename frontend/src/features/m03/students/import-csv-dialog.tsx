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
import { parseEmailCsv } from "./csv-email";

const BATCH = 20;

/**
 * Mời học viên từ tệp CSV (cột email, tên): đọc trong trình duyệt, xem trước
 * danh sách rồi gửi lời mời vào lớp theo lô 20 (giới hạn API lời mời M02).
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

  function reset(value: boolean) {
    setOpen(value);
    if (!value) {
      setRows([]);
      setError("");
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
    for (let index = 0; index < rows.length; index += BATCH) {
      const result = await apiRequest(
        `/api/m02/classes/${classId}/invitations`,
        { body: { recipients: rows.slice(index, index + BATCH) } },
      );
      if (!result.ok) {
        setBusy(false);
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
    toast.success(t("m03StudentsInvitedCount", { count: sent }));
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
                : t("m03StudentsInviteCount", { count: rows.length })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
