"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { AdmissionFormConfig } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { FieldGroup } from "@qllh/ui/components/field";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { AdmissionBadge } from "../admission-badge";
import {
  ApplicationFields,
  readApplicationFields,
  type ApplicationValues,
} from "./application-fields";

export type ApplicantView = ApplicationValues & {
  code: string | null;
  status: string;
  name: string;
  email: string;
  className: string;
  courseName: string;
  publicReason: string | null;
  version: number;
  editable: boolean;
  waitlistPosition: number | null;
  form: AdmissionFormConfig;
};

/**
 * Đơn của người đang xem: khách (cookie 30 phút, `endpoint` công khai) hoặc
 * học viên (`/api/m02/me/applications/:id`). Sửa trường bổ sung, rút đơn.
 */
export function MyApplication({
  application: app,
  endpoint,
  onSignOut,
}: {
  application: ApplicantView;
  endpoint: string;
  onSignOut?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{app.code}</span>
        <AdmissionBadge kind="Application" status={app.status} />
        {app.waitlistPosition ? (
          <span className="text-sm text-muted-foreground">
            {t("m02AdmissionsWaitlistPosition", {
              position: app.waitlistPosition,
            })}
          </span>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {app.courseName} · {app.className} · {app.name} · {app.email}
      </p>
      {app.publicReason ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          {app.publicReason}
        </p>
      ) : null}
      {app.editable ? (
        <form
          method="post"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const fields = readApplicationFields(form, app.form);
            setPending(true);
            const result = await apiRequest(endpoint, {
              method: "PATCH",
              body: {
                ...fields,
                birthDate: undefined,
                expectedVersion: app.version,
              },
            });
            setPending(false);
            if (!result.ok) return toast.error(errorText(result.code));
            toast.success(t("m02AdmissionsApplicationSaved"));
            router.refresh();
          }}
        >
          <FieldGroup className="gap-4">
            <ApplicationFields
              config={app.form}
              values={app}
              includeBirthDate={false}
            />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" {...submitGuard}>
                {t("m02AdmissionsSave")}
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => setWithdrawOpen(true)}
              >
                {t("m02AdmissionsWithdraw")}
              </Button>
            </div>
          </FieldGroup>
        </form>
      ) : null}
      {onSignOut ? (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await apiRequest("/api/m02/public/access", {
                method: "DELETE",
                body: {},
              });
              router.refresh();
            }}
          >
            {t("m02AdmissionsEndSession")}
          </Button>
        </div>
      ) : null}
      <ActionDialog
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        title={t("m02AdmissionsWithdraw")}
        description={t("m02AdmissionsWithdrawHint")}
        submitLabel={t("m02AdmissionsWithdraw")}
        successText={t("m02AdmissionsWithdrawn")}
        destructive
        reason={false}
        onSubmit={() => apiRequest(endpoint, { method: "DELETE", body: {} })}
      />
    </div>
  );
}
