"use client";

import { useTranslations } from "next-intl";
import { M04ComingSoon } from "../shared/coming-soon";

/**
 * Tab Nhật ký trong lớp của học viên (thiết kế 12.4). Chỗ đặt sẵn — nhánh nhật
 * ký thay phần thân, giữ nguyên tên và props.
 */
export function StudentJournalTab({ membershipId }: { membershipId: string }) {
  const t = useTranslations();
  return (
    <div data-membership-id={membershipId}>
      <M04ComingSoon description={t("m04ComingStudentJournal")} />
    </div>
  );
}
