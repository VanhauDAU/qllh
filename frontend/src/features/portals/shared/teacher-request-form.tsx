"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@qllh/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";

type Status = { ok: boolean; text: string } | null;

export function TeacherRequestForm({
  mode,
  embedded = false,
}: {
  mode: "provision" | "referral";
  embedded?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const idPrefix = `teacher-${mode}`;

  async function submit(formData: FormData) {
    setPending(true);
    setStatus(null);
    const body: Record<string, string> = {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phoneE164: String(formData.get("phoneE164") ?? ""),
      workspaceName: String(formData.get("workspaceName") ?? ""),
    };
    if (mode === "provision")
      body.workspaceSlug = String(formData.get("workspaceSlug") ?? "");
    const response = await fetch(
      mode === "provision" ? "/api/m01/admin/teachers" : "/api/m01/referrals",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    setStatus({
      ok: response.ok,
      text: response.ok ? t("teacherCreated") : t("error"),
    });
    setPending(false);
    if (response.ok) router.refresh();
  }

  const field = (
    name: string,
    label: string,
    input: React.ComponentProps<typeof Input>,
  ) => (
    <Field>
      <FieldLabel htmlFor={`${idPrefix}-${name}`}>{label}</FieldLabel>
      <Input id={`${idPrefix}-${name}`} name={name} required {...input} />
    </Field>
  );

  const form = (
    <form action={submit}>
      <FieldGroup className="gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("name", t("name"), {
            minLength: 2,
            maxLength: 100,
            placeholder: t("namePlaceholder"),
          })}
          {field("email", t("email"), {
            type: "email",
            placeholder: t("emailPlaceholder"),
          })}
          {field("phoneE164", t("phone"), {
            type: "tel",
            placeholder: t("phonePlaceholder"),
          })}
          {field("workspaceName", t("workspaceName"), {
            minLength: 2,
            maxLength: 100,
          })}
          {mode === "provision"
            ? field("workspaceSlug", t("workspaceSlug"), {
                minLength: 3,
                maxLength: 50,
              })
            : null}
        </div>
        {status ? (
          <Alert
            role="status"
            variant={status.ok ? "default" : "destructive"}
            className={status.ok ? "border-primary/30 bg-accent" : undefined}
          >
            <AlertDescription
              className={status.ok ? "text-accent-foreground" : undefined}
            >
              {status.text}
            </AlertDescription>
          </Alert>
        ) : null}
        <Field orientation="horizontal" className="justify-end">
          <Button type="submit" disabled={pending}>
            {pending
              ? t("formSaving")
              : mode === "provision"
                ? t("teacherProvision")
                : t("teacherRefer")}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );

  if (embedded) return form;
  return (
    <section className="portal-panel portal-form">
      <h2>
        {mode === "provision" ? t("teacherProvision") : t("teacherRefer")}
      </h2>
      {form}
    </section>
  );
}

export function TeacherCreateDialog() {
  const t = useTranslations();
  return (
    <Dialog>
      <DialogTrigger render={<Button />}>
        <Plus />
        {t("teacherCreate")}
      </DialogTrigger>
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>{t("teacherProvision")}</DialogTitle>
        </DialogHeader>
        <TeacherRequestForm mode="provision" embedded />
      </DialogContent>
    </Dialog>
  );
}
