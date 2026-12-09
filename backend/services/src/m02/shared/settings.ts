import type { Prisma } from "@qllh/database";
import { M02_SETTING_BOUNDS, M02_SETTING_DEFAULTS } from "@qllh/domain";

type NumericKey = keyof typeof M02_SETTING_BOUNDS;

/** Đọc cấu hình hệ thống hiệu lực (override SYSTEM hoặc mặc định), kẹp theo biên. */
export async function readM02NumberSetting(
  tx: Prisma.TransactionClient,
  key: NumericKey,
) {
  const override = await tx.systemSettingOverride.findFirst({
    where: { key, scope: "SYSTEM" },
    select: { value: true },
  });
  const raw = Number(override?.value ?? M02_SETTING_DEFAULTS[key]);
  const [min, max] = M02_SETTING_BOUNDS[key];
  if (!Number.isInteger(raw)) return M02_SETTING_DEFAULTS[key];
  return Math.min(max, Math.max(min, raw));
}

export async function readMinorPolicyVersion(tx: Prisma.TransactionClient) {
  const override = await tx.systemSettingOverride.findFirst({
    where: { key: "protection.minor_policy_version", scope: "SYSTEM" },
    select: { value: true },
  });
  const value = override?.value;
  return typeof value === "string" ? value : "";
}
