"use client";

import { useTranslations } from "next-intl";

/**
 * Điểm ghép giữa hai nhánh M02 (xem docs/02-tong-quan/m02-phan-cong.md):
 * trang chi tiết lớp (nhánh classrooms) render tab "Tuyển sinh" bằng component
 * này; nội dung thật do nhánh admissions hiện thực. Giữ nguyên chữ ký props.
 */
export type ClassAdmissionTabProps = {
  classId: string;
  /** Lớp chỉ cho phép sửa cài đặt tuyển sinh khi ACTIVE và workspace mở. */
  readOnly: boolean;
};

export function ClassAdmissionTab({ classId }: ClassAdmissionTabProps) {
  const t = useTranslations();
  return (
    <p className="text-sm text-muted-foreground" data-class-id={classId}>
      {t("shellPlanned")}
    </p>
  );
}
