"use client";

import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatBytes } from "@/lib/format";

/**
 * Câu lý do dễ hiểu cho mã lỗi tải lên (`m04UploadReason_<MÃ>`); mã lạ dùng
 * `err_<MÃ>` chung nếu có, cuối cùng là câu chung. Không lộ mã kỹ thuật.
 */
export function useUploadReason() {
  const t = useTranslations();
  const locale = useLocale();
  return useCallback(
    (code: string | null | undefined, details?: Record<string, unknown>) => {
      const value = code ?? "UNKNOWN";
      if (value === "FILE_TOO_LARGE") {
        const max = [details?.maxBytes, details?.limitBytes, details?.max].find(
          (item) => typeof item === "number" && item > 0,
        ) as number | undefined;
        return max
          ? t("m04UploadReason_FILE_TOO_LARGE", {
              max: formatBytes(max, locale),
            })
          : t("m04UploadReason_FILE_TOO_LARGE_GENERIC");
      }
      const key = `m04UploadReason_${value}`;
      if (t.has(key)) return t(key);
      if (t.has(`err_${value}`)) return t(`err_${value}`);
      return t("m04UploadReason_UNKNOWN");
    },
    [t, locale],
  );
}
