"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, Trash2, TriangleAlert, Undo2 } from "lucide-react";
import { Alert, AlertDescription } from "@qllh/ui/components/alert";
import { Button } from "@qllh/ui/components/button";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";
import { DataPanel } from "../shared/data-panel";

/** Xuất dữ liệu cá nhân và vùng nguy hiểm: yêu cầu/hủy xóa tài khoản (chờ 30 ngày). */
export function PrivacyCard({ deletionPending }: { deletionPending: boolean }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  return (
    <div className="grid max-w-3xl gap-4">
      <DataPanel
        title={t("accountExport")}
        description={t("accountExportHint")}
      >
        <div className="p-4">
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href="/api/m01/account/export" download />}
          >
            <Download />
            {t("accountExport")}
          </Button>
        </div>
      </DataPanel>
      <DataPanel
        className={deletionPending ? undefined : "border-destructive/30"}
        title={deletionPending ? t("accountCancelDelete") : t("accountDelete")}
        description={t("accountDeleteHint")}
      >
        <div className="grid gap-3 p-4">
          {deletionPending ? (
            <Alert>
              <TriangleAlert />
              <AlertDescription>
                {t("accountDeletionPendingNote")}
              </AlertDescription>
            </Alert>
          ) : null}
          <div>
            <Button
              variant={deletionPending ? "outline" : "destructive"}
              onClick={() => setOpen(true)}
            >
              {deletionPending ? <Undo2 /> : <Trash2 />}
              {deletionPending ? t("accountCancelDelete") : t("accountDelete")}
            </Button>
          </div>
        </div>
      </DataPanel>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={deletionPending ? t("accountCancelDelete") : t("accountDelete")}
        description={
          deletionPending
            ? t("accountCancelDeleteDesc")
            : t("accountDeleteDesc")
        }
        submitLabel={
          deletionPending ? t("accountCancelDelete") : t("accountDelete")
        }
        destructive={!deletionPending}
        reason={false}
        onSubmit={() =>
          apiRequest("/api/m01/account/deletion", {
            method: deletionPending ? "DELETE" : "POST",
            body: deletionPending ? undefined : {},
          })
        }
      />
    </div>
  );
}
