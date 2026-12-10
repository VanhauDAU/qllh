"use client";

import { useTranslations } from "next-intl";
import { M04ComingSoon } from "../shared/coming-soon";

export type ClassDocumentsTabProps = {
  classId: string;
  /** Lớp không còn mở: chỉ xem, không thêm/sửa chia sẻ. */
  readOnly: boolean;
};

/**
 * Tab Tài liệu của lớp (giáo viên, thiết kế 12.3). Chỗ đặt sẵn — nhánh kho
 * tài liệu thay phần thân, giữ nguyên tên và props.
 */
export function ClassDocumentsTab(props: ClassDocumentsTabProps) {
  const t = useTranslations();
  return (
    <div data-class-id={props.classId}>
      <M04ComingSoon description={t("m04ComingClassDocuments")} />
    </div>
  );
}
