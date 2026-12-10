"use client";

import { useTranslations } from "next-intl";
import { Link2 } from "lucide-react";
import {
  MeetLinkButton,
  MeetLinkSource,
} from "@/features/integrations/meet-link-button";
import { useGoogleIntegration } from "@/features/integrations/use-google-integration";
import type { TeacherLesson } from "./schedule-parts";

/**
 * Link Google Meet riêng cho một buổi (thiết kế Google Meet mục 6.2, 9.2).
 * Chỉ buổi trực tuyến DRAFT/SCHEDULED chưa kết thúc; tạo xong buổi được đánh
 * dấu ghi đè như sửa link tay, buổi đã công bố thì học viên được báo.
 */
export function LessonMeetLink({
  lesson,
  dirty,
  onChanged,
}: {
  lesson: TeacherLesson;
  dirty: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const google = useGoogleIntegration();
  // Tích hợp tắt/thiếu env: hộp sửa buổi giữ nguyên như trước.
  if (!google.status?.available) return null;
  const open =
    (lesson.status === "DRAFT" || lesson.status === "SCHEDULED") &&
    new Date(lesson.endsAt).getTime() > Date.now();
  if (lesson.mode !== "ONLINE" || !open) return null;
  const fromMeet =
    lesson.meetingProvider === "GOOGLE_MEET" && lesson.meetingUrl;
  return (
    <div className="grid gap-2 rounded-xl border p-3">
      <p className="text-sm font-medium">{t("meetLessonLinkTitle")}</p>
      {fromMeet ? (
        <MeetLinkSource
          url={lesson.meetingUrl!}
          ownerEmail={lesson.meetOwnerEmail}
        />
      ) : lesson.meetingUrl ? (
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Link2 aria-hidden className="size-3.5 shrink-0" />
          <span className="shrink-0">{t("meetLessonManualLink")}:</span>
          <span className="truncate" title={lesson.meetingUrl}>
            {lesson.meetingUrl}
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">{t("meetLessonNoLink")}</p>
      )}
      <MeetLinkButton
        endpoint={`/api/m03/lessons/${encodeURIComponent(lesson.id)}/meet-link`}
        version={lesson.version}
        hasLink={Boolean(lesson.meetingUrl)}
        published={lesson.status === "SCHEDULED"}
        blockedReason={dirty ? t("meetLessonEditFirst") : undefined}
        onCreated={onChanged}
        onStale={onChanged}
      />
    </div>
  );
}
