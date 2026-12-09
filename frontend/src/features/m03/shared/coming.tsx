import { useTranslations } from "next-intl";
import type { MessageKey } from "@qllh/i18n";
import { MascotNotice } from "@/features/mascot";

/** Chỗ cắm M03 chưa triển khai: thông báo "đang hoàn thiện". */
export function M03Coming({
  description,
  compact = false,
}: {
  description: MessageKey;
  compact?: boolean;
}) {
  const t = useTranslations();
  return (
    <MascotNotice
      variant="coming"
      density={compact ? "compact" : "page"}
      title={t("m03ComingTitle")}
      description={t(description)}
    />
  );
}

/** Props chung của các mục trong chi tiết lớp của học viên. */
export type MemberSectionProps = { classId: string; membershipId: string };

/** Props chung của tab M03 trong chi tiết lớp của giáo viên. */
export type ClassTabProps = { classId: string; readOnly: boolean };
