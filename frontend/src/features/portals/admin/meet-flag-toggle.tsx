"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Video, VideoOff } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

/** Bật/tắt nút tạo link Google Meet cho mọi workspace; có lý do + nhật ký. */
export function MeetFlagToggle({
  enabled,
  version,
}: {
  enabled: boolean;
  version?: number;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const title = enabled ? t("adminMeetTurnOff") : t("adminMeetTurnOn");
  return (
    <>
      <Button
        variant={enabled ? "outline" : "default"}
        onClick={() => setOpen(true)}
      >
        {enabled ? <VideoOff /> : <Video />}
        {title}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={
          enabled ? t("adminMeetTurnOffDesc") : t("adminMeetTurnOnDesc")
        }
        submitLabel={title}
        destructive={enabled}
        onSubmit={(form) =>
          apiRequest("/api/m01/admin/settings", {
            method: "PATCH",
            body: {
              key: "integrations.google_meet_enabled",
              value: !enabled,
              reason: form.get("reason"),
              expectedVersion: version,
            },
          })
        }
      />
    </>
  );
}
