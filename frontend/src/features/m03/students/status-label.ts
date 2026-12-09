import type { useTranslations } from "next-intl";
/** Nhãn trạng thái học viên/yêu cầu của ba locale, giữ nguyên mã lạ để chẩn đoán. */
export function studentStatusLabel(
  t: ReturnType<typeof useTranslations>,
  value: string,
) {
  const key = `m03StudentsStatus_${value}`;
  return t.has(key) ? t(key) : value;
}
