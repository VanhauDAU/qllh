"use client";

import { useTranslations } from "next-intl";
import { ComingRow } from "../shared/coming-row";

/**
 * Chỗ cắm ô Bài tập trong tab Nhận xét (thiết kế M05 12.4) — `feat/m05-grading`
 * thay ruột; chỉ đọc, bấm thì mở màn chấm.
 * - `membershipId: null`: màn "Cả lớp";
 * - có `membershipId`: cột bên khi đang nhận xét một học viên.
 */
export function LessonHomeworkPanel({
  membershipId,
}: {
  lessonId: string;
  membershipId: string | null;
}) {
  const t = useTranslations();
  if (membershipId) return null;
  return <ComingRow label={t("m04FbHomework")} badge={t("m04FbComing")} />;
}
