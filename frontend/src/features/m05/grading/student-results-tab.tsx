"use client";

import type { FC } from "react";
import { useTranslations } from "next-intl";
import { MascotNotice } from "@/features/mascot";

/**
 * Chỗ cắm tab "Bài tập/kết quả" trong hồ sơ học viên (thiết kế M05 12.4) —
 * `feat/m05-grading` thay ruột.
 */
export const StudentResultsTab: FC<{ studentId: string }> = () => {
  const t = useTranslations();
  return (
    <MascotNotice
      variant="coming"
      density="compact"
      title={t("m02ClassroomsComingTitle")}
      description={t("m03StudentsAssignmentsComing")}
    />
  );
};
