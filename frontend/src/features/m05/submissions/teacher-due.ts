import { localToInstants } from "@qllh/domain";

/** Giờ nhập thuộc múi giờ lớp. Buộc chọn giờ không mơ hồ khi đồng hồ đổi DST. */
export function teacherDueIso(
  value: FormDataEntryValue | null,
  timeZone: string,
) {
  if (!value) return null;
  if (typeof value !== "string") return undefined;
  const parts = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value);
  if (!parts) return undefined;
  try {
    const choices = localToInstants(parts[1]!, parts[2]!, timeZone);
    return choices.length === 1 ? choices[0]!.toISOString() : undefined;
  } catch {
    return undefined;
  }
}
