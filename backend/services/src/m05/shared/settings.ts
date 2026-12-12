import type { Prisma } from "@qllh/database";
import {
  M05_FLAG_DEFAULTS,
  M05_SETTING_BOUNDS,
  M05_SETTING_DEFAULTS,
  type M05FlagKey,
  type M05SettingKey,
} from "@qllh/domain";

function clamp(key: M05SettingKey, value: unknown) {
  const raw = Number(value ?? M05_SETTING_DEFAULTS[key]);
  const [min, max] = M05_SETTING_BOUNDS[key];
  if (!Number.isInteger(raw)) return M05_SETTING_DEFAULTS[key];
  return Math.min(max, Math.max(min, raw));
}

/** Đọc cấu hình M05 (override SYSTEM hoặc mặc định), kẹp theo biên S13-C. */
export async function readM05Settings<K extends M05SettingKey>(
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

export async function readM05Flag(
  tx: Prisma.TransactionClient,
  key: M05FlagKey,
): Promise<boolean> {
  const override = await tx.systemSettingOverride.findFirst({
    where: { key, scope: "SYSTEM" },
    select: { value: true },
  });
  if (!override) return M05_FLAG_DEFAULTS[key];
  return override.value === true || override.value === "true";
}
