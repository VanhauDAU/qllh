"use client";

import { useTranslations } from "next-intl";
import { MascotNotice } from "@/features/mascot";

/**
 * Chỗ đặt sẵn cho tính năng M04 đang làm (nhánh tính năng sẽ thay): "Sắp có"
 * + một câu giải thích, không dữ liệu giả.
 */
export function M04ComingSoon({
  description,
  compact = false,
}: {
  description: string;
  compact?: boolean;
}) {
  const t = useTranslations();
  return (
    <MascotNotice
      variant="coming"
      density={compact ? "compact" : "page"}
      title={t("m04ComingTitle")}
      description={description}
    />
  );
}
