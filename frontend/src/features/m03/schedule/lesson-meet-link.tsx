"use client";

import { useTranslations } from "next-intl";
import {
  MeetLinkButton,
  MeetLinkSource,
} from "@/features/integrations/meet-link-button";
import { useGoogleIntegration } from "@/features/integrations/use-google-integration";
import type { TeacherLesson } from "./schedule-parts";

/**
 * Link Google Meet riêng cho một buổi (thiết kế Google Meet mục 6.2, 9.2),
 * đặt ngay dưới ô link của hộp sửa buổi: nhãn "Google Meet · email" khi link
 * đang lưu do Meet tạo và chưa bị sửa tay, kèm nút tạo phòng. Chỉ buổi trực
 * tuyến DRAFT/SCHEDULED chưa kết thúc; tạo xong buổi được đánh dấu ghi đè như
 * sửa link tay, buổi đã công bố thì học viên được báo.
 */
export function LessonMeetLink({
  lesson,
  draftUrl,
  dirty,
  onChanged,
}: {
  lesson: TeacherLesson;
  /** Link đang gõ trong ô: khác link đã lưu thì ẩn nhãn Meet (`MANUAL`). */
  draftUrl: string;
  dirty: boolean;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const google = useGoogleIntegration();
  // Tích hợp tắt/thiếu env: chỉ còn ô nhập link tay.
  if (!google.status?.available) return null;
  const open =
    (lesson.status === "DRAFT" || lesson.status === "SCHEDULED") &&
    new Date(lesson.endsAt).getTime() > Date.now();
  if (lesson.mode !== "ONLINE" || !open) return null;
  const fromMeet =
    lesson.meetingProvider === "GOOGLE_MEET" &&
    lesson.meetingUrl !== null &&
    draftUrl === lesson.meetingUrl;
  return (
    <div className="grid gap-2">
      {fromMeet ? (
        <MeetLinkSource
          url={lesson.meetingUrl!}
          ownerEmail={lesson.meetOwnerEmail}
        />
      ) : null}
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
