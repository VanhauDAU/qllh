"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";

/** Q08: khách nhập đường dẫn workspace + email + mã DK để nhận liên kết 60 phút. */
export function AccessRequestForm() {
  const t = useTranslations();
  const locale = useLocale();
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <p className="text-sm" role="status">
        {t("m02AdmissionsAccessLinkSent")}
      </p>
    );
  return (
    <form
      method="post"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        setPending(true);
        const result = await apiRequest("/api/m02/public/access-link", {
          body: {
            slug: String(form.get("slug") ?? "").trim(),
            email: String(form.get("email") ?? "").trim(),
            code: String(form.get("code") ?? "")
              .trim()
              .toUpperCase(),
            locale,
          },
        });
        setPending(false);
        if (!result.ok) return toast.error(errorText(result.code));
        setSent(true);
      }}
    >
      <FieldGroup className="gap-4">
        <Field>
          <FieldLabel htmlFor="access-slug">
            {t("m02AdmissionsWorkspaceSlug")}
          </FieldLabel>
          <Input id="access-slug" name="slug" required maxLength={60} />
          <FieldDescription>
            {t("m02AdmissionsWorkspaceSlugHint")}
          </FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor="access-email">
            {t("m02AdmissionsEmail")}
          </FieldLabel>
          <Input
            id="access-email"
            name="email"
            type="email"
            required
            autoComplete="email"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="access-code">
            {t("m02AdmissionsApplicationCode")}
          </FieldLabel>
          <Input
            id="access-code"
            name="code"
            required
            placeholder="DK001"
            maxLength={20}
          />
        </Field>
        <Button type="submit" {...submitGuard}>
          {t("m02AdmissionsSendAccessLink")}
        </Button>
      </FieldGroup>
    </form>
  );
}
