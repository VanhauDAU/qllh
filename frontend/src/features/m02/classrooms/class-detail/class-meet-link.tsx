"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@qllh/ui/components/alert-dialog";
import { toast } from "@qllh/ui/components/sonner";
import {
  MeetLinkButton,
  MeetLinkSource,
} from "@/features/integrations/meet-link-button";
import { apiRequest, useErrorText } from "@/lib/api-client";
import type { ClassDetail } from "./types";

type Created = {
  class: { version: number };
  replaced: boolean;
  futureLessons: number;
};

/**
 * Link Google Meet mặc định của lớp (thiết kế Google Meet mục 6.3, 9.2):
 * nhãn nguồn + nút tạo; tạo xong hỏi có áp link mới cho các buổi tương lai
 * chưa ghi đè không (thiết kế M03 mục 7.2).
 */
export function ClassMeetLink({
  detail,
  draftUrl,
  dirty,
  onChanged,
}: {
  detail: ClassDetail;
  draftUrl: string;
  dirty: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [apply, setApply] = useState<{ count: number; version: number } | null>(
    null,
  );
  const [applying, setApplying] = useState(false);
  const fromMeet =
    detail.meetingProvider === "GOOGLE_MEET" &&
    detail.meetingUrl !== null &&
    draftUrl === detail.meetingUrl;

  async function applyToLessons() {
    if (!apply) return;
    setApplying(true);
    const result = await apiRequest<{ count: number }>(
      `/api/m03/classes/${encodeURIComponent(detail.id)}/apply-class-link`,
      { body: { classVersion: apply.version } },
    );
    setApplying(false);
    if (result.ok)
      toast.success(t("meetApplied", { count: result.data.count }));
    else toast.error(errorText(result.code));
    setApply(null);
    onChanged();
  }

  return (
    <div className="grid gap-2">
      {fromMeet ? (
        <MeetLinkSource
          url={detail.meetingUrl!}
          ownerEmail={detail.meetOwnerEmail}
        />
      ) : null}
      <MeetLinkButton<Created & { replaced: boolean }>
        endpoint={`/api/m02/classes/${encodeURIComponent(detail.id)}/meet-link`}
        version={detail.version}
        hasLink={Boolean(detail.meetingUrl)}
        blockedReason={dirty ? t("meetSaveFirst") : undefined}
        onStale={onChanged}
        onCreated={(result) => {
          if (result.futureLessons > 0)
            setApply({
              count: result.futureLessons,
              version: result.class.version,
            });
          else onChanged();
        }}
      />
      <AlertDialog
        open={apply !== null}
        onOpenChange={(open) => {
          if (!open && !applying) {
            setApply(null);
            onChanged();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("meetApplyTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("meetApplyBody", { count: apply?.count ?? 0 })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={applying}>
              {t("meetApplySkip")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={applying}
              onClick={() => void applyToLessons()}
            >
              {t("meetApplyConfirm", { count: apply?.count ?? 0 })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
