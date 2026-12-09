"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { useFormSubmit } from "@/features/portals/account/form-status";

/** Gửi lại (≤3, cách 60 giây), thu hồi (cần lý do), phát hành lại khi sai email. */
export function InvitationActions({
  id,
  email,
  name,
}: {
  id: string;
  email: string;
  name: string | null;
}) {
  const t = useTranslations();
  const { run } = useFormSubmit();
  const [dialog, setDialog] = useState<"revoke" | "reissue" | null>(null);
  const call = (action: string, body: unknown = {}) =>
    apiRequest(`/api/m02/invitations/${id}/${action}`, { body });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("m02AdmissionsActions")}
            />
          }
        >
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() =>
              void run(() => call("resend"), t("m02AdmissionsInvitationResent"))
            }
          >
            {t("m02AdmissionsResend")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setDialog("reissue")}>
            {t("m02AdmissionsReissue")}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("revoke")}
          >
            {t("m02AdmissionsRevoke")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ActionDialog
        open={dialog === "revoke"}
        onOpenChange={(value) => setDialog(value ? "revoke" : null)}
        title={t("m02AdmissionsRevoke")}
        description={t("m02AdmissionsRevokeHint", { email })}
        submitLabel={t("m02AdmissionsRevoke")}
        destructive
        onSubmit={(form) =>
          call("revoke", { reason: String(form.get("reason") ?? "") })
        }
      />
      <ActionDialog
        open={dialog === "reissue"}
        onOpenChange={(value) => setDialog(value ? "reissue" : null)}
        title={t("m02AdmissionsReissue")}
        description={t("m02AdmissionsReissueHint")}
        submitLabel={t("m02AdmissionsSendInvitation")}
        onSubmit={(form) =>
          call("reissue", {
            email: String(form.get("email") ?? "").trim(),
            name: String(form.get("name") ?? "").trim() || undefined,
            reason: String(form.get("reason") ?? ""),
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={`reissue-email-${id}`}>
            {t("m02AdmissionsEmail")}
          </FieldLabel>
          <Input
            id={`reissue-email-${id}`}
            name="email"
            type="email"
            required
            defaultValue={email}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`reissue-name-${id}`}>
            {t("m02AdmissionsRecipientName")}
          </FieldLabel>
          <Input
            id={`reissue-name-${id}`}
            name="name"
            maxLength={100}
            defaultValue={name ?? ""}
          />
        </Field>
      </ActionDialog>
    </>
  );
}
