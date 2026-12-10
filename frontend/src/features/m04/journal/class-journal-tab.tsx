"use client";

import { useTranslations } from "next-intl";
import { M04ComingSoon } from "../shared/coming-soon";

export type ClassJournalTabProps = {
  classId: string;
  /** Lớp không còn mở: chỉ xem nhật ký đã có. */
  readOnly: boolean;
};

/**
 * Tab Nhật ký của lớp (giáo viên, thiết kế 12.3). Chỗ đặt sẵn — nhánh nhật ký
 * thay phần thân, giữ nguyên tên và props.
 */
export function ClassJournalTab(props: ClassJournalTabProps) {
  const t = useTranslations();
  return (
    <div data-class-id={props.classId}>
      <M04ComingSoon description={t("m04ComingClassJournal")} />
    </div>
  );
}
