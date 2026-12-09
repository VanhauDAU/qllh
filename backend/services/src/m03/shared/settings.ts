import type { Prisma } from "@qllh/database";
import {
  M03_SETTING_BOUNDS,
  M03_SETTING_DEFAULTS,
  type M03SettingKey,
} from "@qllh/domain";

/** Đọc cấu hình hệ thống M03 (override SYSTEM hoặc mặc định), kẹp theo biên. */
export async function readM03Setting(
  tx: Prisma.TransactionClient,
  key: M03SettingKey,
) {
  const override = await tx.systemSettingOverride.findFirst({
    where: { key, scope: "SYSTEM" },
    select: { value: true },
  });
  const raw = Number(override?.value ?? M03_SETTING_DEFAULTS[key]);
  const [min, max] = M03_SETTING_BOUNDS[key];
  if (!Number.isInteger(raw)) return M03_SETTING_DEFAULTS[key];
  return Math.min(max, Math.max(min, raw));
}

/** Đọc nhiều khóa một lần (một truy vấn). */
export async function readM03Settings<K extends M03SettingKey>(
  tx: Prisma.TransactionClient,
  keys: readonly K[],
) {
  const overrides = await tx.systemSettingOverride.findMany({
    where: { key: { in: [...keys] }, scope: "SYSTEM" },
    select: { key: true, value: true },
  });
  const result = {} as Record<K, number>;
  for (const key of keys) {
    const raw = Number(
      overrides.find((row) => row.key === key)?.value ??
        M03_SETTING_DEFAULTS[key],
    );
    const [min, max] = M03_SETTING_BOUNDS[key];
    result[key] = Number.isInteger(raw)
      ? Math.min(max, Math.max(min, raw))
      : M03_SETTING_DEFAULTS[key];
  }
  return result;
}

/** Ngưỡng gợi ý đi muộn của lớp (Q12): lớp ghi đè, không thì cấu hình Admin. */
export async function lateThresholdFor(
  tx: Prisma.TransactionClient,
  classroom: { lateThresholdMinutes: number | null },
) {
  return (
    classroom.lateThresholdMinutes ??
    (await readM03Setting(tx, "attendance.late_threshold_minutes"))
  );
}
