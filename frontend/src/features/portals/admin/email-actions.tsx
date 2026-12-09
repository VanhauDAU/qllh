"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCw } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

/** ADMIN-023: gửi lại một email lỗi qua hàng đợi; kết quả cập nhật ở bảng. */
export function EmailResendAction({
  deliveryId,
  label,
  recipient,
}: {
  deliveryId: string;
  label: string;
  recipient: string;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <RotateCw />
        {t("emailResend")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={t("emailResendTitle")}
        description={t("emailResendDesc", { template: label, recipient })}
        submitLabel={t("emailResend")}
        reason={false}
        onSubmit={() =>
          apiRequest("/api/m01/admin/email", {
            method: "POST",
            body: { deliveryId },
          })
        }
      />
    </>
  );
}
