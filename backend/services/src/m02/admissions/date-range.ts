/**
 * Bộ lọc "từ ngày – đến ngày" của tuyển sinh là ngày theo giờ địa phương của
 * giáo viên (múi giờ trong hồ sơ), không phải ngày UTC: lấy 00:00 UTC sẽ lệch
 * 7 giờ với Asia/Ho_Chi_Minh, đơn nộp buổi sáng sớm rơi sang ngày trước.
 */
import type { Prisma } from "@qllh/database";
import { addLocalDays, isValidTimeZone, startOfLocalDay } from "@qllh/domain";

const FALLBACK_TIMEZONE = "Asia/Ho_Chi_Minh";

export async function teacherLocalDayRange(
  tx: Prisma.TransactionClient,
  actorId: string,
  from?: string,
  to?: string,
): Promise<{ gte?: Date; lt?: Date }> {
  if (!from && !to) return {};
  const profile = await tx.userProfile.findUnique({
    where: { userId: actorId },
    select: { timezone: true },
  });
  const timezone =
    profile?.timezone && isValidTimeZone(profile.timezone)
      ? profile.timezone
      : FALLBACK_TIMEZONE;
  return {
    ...(from ? { gte: startOfLocalDay(from, timezone) } : {}),
    ...(to ? { lt: startOfLocalDay(addLocalDays(to, 1), timezone) } : {}),
  };
}
