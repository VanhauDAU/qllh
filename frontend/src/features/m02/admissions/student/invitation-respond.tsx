"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { LogIn } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { useFormSubmit } from "@/features/portals/account/form-status";

/** Nhận lời một chạm: bấm "Vào lớp" là vào lớp với học phí đã hiện ở trên. */
export function InvitationRespond({ id }: { id: string }) {
  const t = useTranslations();
  const { pending, run } = useFormSubmit();
  const [declineOpen, setDeclineOpen] = useState(false);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          () =>
            apiRequest(`/api/m02/me/invitations/${id}/accept`, { body: {} }),
          t("m02AdmissionsJoined"),
        );
      }}
    >
      <Button type="submit" disabled={pending}>
        <LogIn aria-hidden />
        {t("m02AdmissionsJoinClass")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        onClick={() => setDeclineOpen(true)}
      >
        {t("m02AdmissionsDecline")}
      </Button>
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
