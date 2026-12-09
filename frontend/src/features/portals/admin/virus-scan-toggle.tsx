"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ShieldCheck, ShieldOff, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Button } from "@qllh/ui/components/button";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

/** Bật/tắt quét virus cho ảnh tải lên; luôn yêu cầu lý do và ghi nhật ký. */
export function VirusScanToggle({
  enabled,
  version,
}: {
  enabled: boolean;
  version?: number;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const next = !enabled;
  return (
    <>
      <Button
        variant={enabled ? "outline" : "default"}
        onClick={() => setOpen(true)}
      >
        {enabled ? <ShieldOff /> : <ShieldCheck />}
        {enabled ? t("virusScanTurnOff") : t("virusScanTurnOn")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={enabled ? t("virusScanTurnOff") : t("virusScanTurnOn")}
        description={
          enabled ? t("virusScanTurnOffDesc") : t("virusScanTurnOnDesc")
        }
        submitLabel={enabled ? t("virusScanTurnOff") : t("virusScanTurnOn")}
        destructive={enabled}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/settings", {
            method: "PATCH",
            body: {
              key: "media.virus_scan_enabled",
              value: next,
              reason: form.get("reason"),
              expectedVersion: version,
            },
          })
        }
      >
        {enabled ? (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertDescription>{t("virusScanOffRisk")}</AlertDescription>
          </Alert>
        ) : null}
      </ActionDialog>
    </>
  );
}
