"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MailCheck, MessageSquareText } from "lucide-react";
import type { AdmissionFormConfig } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { ApplicationFields, readApplicationFields } from "./application-fields";

/**
 * SQ-M02-04: khách gửi đơn (phản hồi trung tính, chờ xác minh email); học viên
 * đã đăng nhập gửi thẳng và nhận mã DK ngay.
 */
export function ApplicationForm({
  slug,
  classCode,
  formVersionId,
  config,
  student,
}: {
  slug: string;
  classCode: string;
  formVersionId: string;
  config: AdmissionFormConfig;
  student: { name: string; email: string } | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [done, setDone] = useState<null | {
    status: string;
    code?: string | null;
  }>(null);

  if (done)
    return (
      <div
        className="grid justify-items-center gap-3 py-6 text-center"
        role="status"
      >
        <MailCheck className="size-10 text-primary" aria-hidden />
        <p className="font-medium">
          {done.status === "CHECK_EMAIL"
            ? t("m02AdmissionsCheckEmail")
            : t("m02AdmissionsStudentSubmitted", {
                code: done.code ?? "",
                status: t(`m02AdmissionsStatusApplication_${done.status}`),
              })}
        </p>
        {done.status === "CHECK_EMAIL" ? (
          <p className="text-sm text-muted-foreground">
            {t("m02AdmissionsCheckEmailHint")}
          </p>
        ) : null}
      </div>
    );

  return (
    <form
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const body = {
          formVersionId,
          name: String(form.get("name") ?? "").trim(),
          email: String(form.get("email") ?? "").trim(),
          phoneE164: String(form.get("phoneE164") ?? "").trim() || undefined,
          ...readApplicationFields(form, config),
          acceptTerms: form.get("acceptTerms") === "on",
          marketingConsent: form.get("marketingConsent") === "on",
          locale,
          website: String(form.get("website") ?? ""),
        };
        setPending(true);
        const result = student
          ? await apiRequest<{ status: string; code: string | null }>(
              "/api/m02/me/applications",
              {
                body: { ...body, slug, classCode },
              },
            )
          : await apiRequest<{ status: string }>(
              `/api/m02/public/${encodeURIComponent(slug)}/classes/${encodeURIComponent(classCode)}`,
              { body },
            );
        setPending(false);
        if (!result.ok) return toast.error(errorText(result.code));
        setDone(result.data);
      }}
    >
      <FieldGroup className="gap-4">
        {config.teacherNote ? (
          <aside
            aria-label={t("m02AdmissionsTeacherNote")}
            className="flex gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm"
          >
            <MessageSquareText
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-primary"
            />
            <div className="min-w-0">
              <p className="font-medium">{t("m02AdmissionsTeacherNote")}</p>
              <p className="whitespace-pre-line break-words text-muted-foreground">
                {config.teacherNote}
              </p>
            </div>
          </aside>
        ) : null}
        {student ? (
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">
            {t("m02AdmissionsSubmittingAs", {
              name: student.name,
              email: student.email,
            })}
          </p>
        ) : (
          <>
            <Field>
              <FieldLabel htmlFor="app-name">
                {t("m02AdmissionsFullName")} *
              </FieldLabel>
              <Input
                id="app-name"
                name="name"
                required
                minLength={2}
                maxLength={100}
                autoComplete="name"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="app-email">
                {t("m02AdmissionsEmail")} *
              </FieldLabel>
              <Input
                id="app-email"
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
              />
            </Field>
          </>
        )}
        <Field>
          <FieldLabel htmlFor="app-phone">
            {t("m02AdmissionsPhone")} *
          </FieldLabel>
          <Input
            id="app-phone"
            name="phoneE164"
            type="tel"
            required={!student}
            placeholder={t("phonePlaceholder")}
            autoComplete="tel"
          />
        </Field>
        <ApplicationFields config={config} />
        {/* Honeypot: ẩn với người dùng và trình đọc màn hình. */}
        <div
          aria-hidden
          className="absolute -left-[9999px] h-0 overflow-hidden"
        >
          <label>
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="acceptTerms"
            required
            className="mt-0.5 size-4 accent-primary"
          />
          <span>{t("m02AdmissionsAcceptTerms")}</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="marketingConsent"
            className="mt-0.5 size-4 accent-primary"
          />
          <span>{t("m02AdmissionsMarketingConsent")}</span>
        </label>
        <Button type="submit" {...submitGuard}>
          {pending ? t("formSaving") : t("m02AdmissionsSubmitApplication")}
        </Button>
      </FieldGroup>
    </form>
  );
}
