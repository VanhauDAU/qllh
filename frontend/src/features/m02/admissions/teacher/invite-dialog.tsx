"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { MailPlus } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { InvitationExtraFields } from "./application-detail";
import { useBulkSummary } from "./bulk-summary";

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

export function InviteDialog({
  classes,
}: {
  classes: { id: string; label: string; fee: string }[];
}) {
  const t = useTranslations();
  const summary = useBulkSummary();
  const [open, setOpen] = useState(false);
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const fee = classes.find((row) => row.id === classId)?.fee;
  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={!classes.length}>
        <MailPlus aria-hidden />
        {t("m02AdmissionsInviteStudents")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        size="wide"
        title={t("m02AdmissionsInviteStudents")}
        description={t("m02AdmissionsInviteHint")}
        submitLabel={t("m02AdmissionsSendInvitation")}
        successText={t("m02AdmissionsInvitationSent")}
        reason={false}
        onSubmit={async (form) => {
          const text = (key: string) =>
            String(form.get(key) ?? "").trim() || undefined;
          const result = await apiRequest<{ results: { outcome: string }[] }>(
            `/api/m02/classes/${classId}/invitations`,
            {
              body: {
                recipients: parseRecipients(
                  String(form.get("recipients") ?? ""),
                ),
                message: text("message"),
                feeOverride: text("feeOverride") ?? null,
                feeReason: text("feeReason"),
                waitlistBypassReason: text("waitlistBypassReason"),
              },
            },
          );
          if (result.ok && result.data.results.length > 1)
            summary(result.data.results);
          return result;
        }}
      >
        <Field>
          <FieldLabel htmlFor="invite-class">
            {t("m02AdmissionsClass")}
          </FieldLabel>
          <NativeSelect
            id="invite-class"
            className="w-full"
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            {classes.map((row) => (
              <NativeSelectOption key={row.id} value={row.id}>
                {row.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {fee ? (
            <FieldDescription>
              {t("m02AdmissionsClassFee", { fee })}
            </FieldDescription>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor="invite-recipients">
            {t("m02AdmissionsRecipients")}
          </FieldLabel>
          <Textarea
            id="invite-recipients"
            name="recipients"
            rows={5}
            required
            placeholder={t("m02AdmissionsRecipientsPlaceholder")}
          />
          <FieldDescription>
            {t("m02AdmissionsRecipientsHint")}
          </FieldDescription>
        </Field>
        <InvitationExtraFields />
      </ActionDialog>
    </>
  );
}
