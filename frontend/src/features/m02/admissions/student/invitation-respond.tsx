"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { useFormSubmit } from "@/features/portals/account/form-status";

/** Nhận lời cần xác nhận học phí và điều khoản vào lớp (CLASS_ENROLMENT). */
export function InvitationRespond({ id, fee }: { id: string; fee: string }) {
  const t = useTranslations();
  const { pending, run } = useFormSubmit();
  const [declineOpen, setDeclineOpen] = useState(false);
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          () =>
            apiRequest(`/api/m02/me/invitations/${id}/accept`, {
              body: { confirmFee: true, acceptTerms: true },
            }),
          t("m02AdmissionsJoined"),
        );
      }}
    >
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          required
          className="mt-0.5 size-4 accent-primary"
        />
        <span>{t("m02AdmissionsConfirmFee", { fee })}</span>
      </label>
      <label className="flex items-start gap-2">
        <input
          type="checkbox"
          required
          className="mt-0.5 size-4 accent-primary"
        />
        <span>{t("m02AdmissionsAcceptClassTerms")}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>
          {t("m02AdmissionsAccept")}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setDeclineOpen(true)}
        >
          {t("m02AdmissionsDecline")}
        </Button>
      </div>
      <ActionDialog
        open={declineOpen}
        onOpenChange={setDeclineOpen}
        title={t("m02AdmissionsDecline")}
        description={t("m02AdmissionsDeclineHint")}
        submitLabel={t("m02AdmissionsDecline")}
        destructive
        reason={false}
        onSubmit={(form) =>
          apiRequest(`/api/m02/me/invitations/${id}/decline`, {
            body: {
              reason:
                String(form.get("declineReason") ?? "").trim() || undefined,
            },
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={`decline-${id}`}>
            {t("m02AdmissionsDeclineReason")}
          </FieldLabel>
          <Textarea
            id={`decline-${id}`}
            name="declineReason"
            rows={2}
            maxLength={500}
          />
        </Field>
      </ActionDialog>
    </form>
  );
}
