"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

/** ADMIN-005/006: duyệt tạo tài khoản + workspace, hoặc từ chối có lý do. */
export function ReferralActions({
  referral,
}: {
  referral: { id: string; name: string; email: string; workspaceName: string };
}) {
  const t = useTranslations();
  const slugId = useId();
  const [dialog, setDialog] = useState<"approve" | "reject" | null>(null);
  const who = `${referral.name} · ${referral.email}`;
  return (
    <div className="flex justify-end gap-1.5">
      <Button size="sm" onClick={() => setDialog("approve")}>
        <Check />
        {t("referralApprove")}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setDialog("reject")}>
        <X />
        {t("referralReject")}
      </Button>
      <ActionDialog
        open={dialog === "approve"}
        onOpenChange={(next) => setDialog(next ? "approve" : null)}
        title={t("referralApprove")}
        description={`${who}. ${t("referralApproveDesc", { workspace: referral.workspaceName })}`}
        submitLabel={t("referralApprove")}
        reason={false}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/referrals", {
            method: "PATCH",
            body: {
              referralId: referral.id,
              decision: "APPROVE",
              workspaceSlug: form.get("slug"),
            },
          })
        }
      >
        <Field>
          <FieldLabel htmlFor={slugId}>{t("workspaceSlug")}</FieldLabel>
          <Input
            id={slugId}
            name="slug"
            minLength={3}
            maxLength={50}
            pattern="[a-z0-9-]+"
            required
          />
          <FieldDescription>{t("workspaceSlugHint")}</FieldDescription>
        </Field>
      </ActionDialog>
      <ActionDialog
        open={dialog === "reject"}
        onOpenChange={(next) => setDialog(next ? "reject" : null)}
        title={t("referralReject")}
        description={`${who}. ${t("referralRejectDesc")}`}
        submitLabel={t("referralReject")}
        destructive
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/referrals", {
            method: "PATCH",
            body: {
              referralId: referral.id,
              decision: "REJECT",
              reason: form.get("reason"),
            },
          })
        }
      />
    </div>
  );
}
