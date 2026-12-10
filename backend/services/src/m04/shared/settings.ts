import type { Prisma } from "@qllh/database";
import {
  M04_SETTING_BOUNDS,
  M04_SETTING_DEFAULTS,
  type FormatGroup,
  type M04SettingKey,
} from "@qllh/domain";

function clamp(key: M04SettingKey, value: unknown) {
  const raw = Number(value ?? M04_SETTING_DEFAULTS[key]);
  const [min, max] = M04_SETTING_BOUNDS[key];
  if (!Number.isInteger(raw)) return M04_SETTING_DEFAULTS[key];
  return Math.min(max, Math.max(min, raw));
}

/** Đọc cấu hình M04 (override SYSTEM hoặc mặc định), kẹp theo biên an toàn. */
export async function readM04Setting(
  tx: Prisma.TransactionClient,
  key: M04SettingKey,
) {
  const override = await tx.systemSettingOverride.findFirst({
    where: { key, scope: "SYSTEM" },
    select: { value: true },
  });
  return clamp(key, override?.value);
}

/** Đọc nhiều khóa một lần (một truy vấn). */
export async function readM04Settings<K extends M04SettingKey>(
  tx: Prisma.TransactionClient,
  keys: readonly K[],
) {
  const overrides = await tx.systemSettingOverride.findMany({
    where: { key: { in: [...keys] }, scope: "SYSTEM" },
    select: { key: true, value: true },
  });
  const result = {} as Record<K, number>;
  for (const key of keys)
    result[key] = clamp(key, overrides.find((row) => row.key === key)?.value);
  return result;
}

/** Trần byte Admin đặt cho một nhóm định dạng (dùng với `effectiveMaxBytes`). */
export function formatMaxBytesKey(group: FormatGroup) {
  return `storage.format_max_bytes.${group}` as M04SettingKey;
}
