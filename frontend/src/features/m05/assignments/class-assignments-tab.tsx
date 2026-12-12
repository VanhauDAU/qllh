"use client";

import type { FC } from "react";
import { useTranslations } from "next-intl";
import { MascotNotice } from "@/features/mascot";

/**
 * Chỗ cắm tab Bài tập của lớp (thiết kế M05 12.4) — `feat/m05-assignments` thay
 * ruột: chế độ Danh sách; chế độ Bảng điểm dùng `GradebookPanel`.
 */
export const ClassAssignmentsTab: FC<{
  classId: string;
  readOnly: boolean;
}> = () => {
  const t = useTranslations();
  return (
    <MascotNotice
      variant="coming"
      title={t("m02ClassroomsComingTitle")}
      description={t("m02ClassroomsComingAssignments")}
    />
  );
};
