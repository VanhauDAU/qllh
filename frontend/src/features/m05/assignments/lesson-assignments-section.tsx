"use client";

import type { FC } from "react";
import { useTranslations } from "next-intl";
import { ComingRow } from "../shared/coming-row";

/**
 * Chỗ cắm ô Bài tập của buổi trong tab Chương trình (thiết kế M05 12.4) —
 * `feat/m05-assignments` thay ruột.
 */
export const LessonAssignmentsSection: FC<{
  lessonId: string;
  lessonCode: string;
  editable: boolean;
}> = () => {
  const t = useTranslations();
  return (
    <ComingRow label={t("m04ProgramHomework")} badge={t("m04ProgramComing")} />
  );
};
