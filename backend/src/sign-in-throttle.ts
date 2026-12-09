import { createHash } from "node:crypto";
import { db } from "@qllh/database";
import { M01_LIMITS, normalizeEmail } from "@qllh/domain";

/*
 * AT-003 — giới hạn đăng nhập sai (quyết định của chủ dự án ngày 09/12/2026):
 * - Theo tài khoản: 5 lần SAI/15 phút thì tạm khóa đăng nhập của email đó;
 *   tái phạm thì thời gian khóa tăng gấp đôi (tối đa 24 giờ), không khóa vĩnh
 *   viễn. Đăng nhập đúng xóa bộ đếm. Lần đăng nhập đúng không bị tính.
 * - Theo IP: chỉ đếm lần sai, ngưỡng cao hơn để cả lớp dùng chung mạng vẫn
 *   đăng nhập được, nhưng chặn dò mật khẩu hàng loạt.
 * Khóa theo email đã băm (kể cả email không tồn tại) nên phản hồi không tiết
 * lộ email nào có trong hệ thống. Bộ đếm lưu trong bảng RateLimit.
 */
const WINDOW_MS = M01_LIMITS.signInWindowSeconds * 1000;
const MAX_LOCK_MS = 24 * 60 * 60 * 1000;
/** Sau 24 giờ không bị khóa lại, mức tái phạm trở về ban đầu. */
const STRIKE_RESET_MS = 24 * 60 * 60 * 1000;

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex").slice(0, 40);
const keys = (email: string) => {
  const id = hash(normalizeEmail(email));
  return { failures: `m01-signin-fail:${id}`, lock: `m01-signin-lock:${id}` };
};
const ipKey = (ip: string) => `m01-signin-ipfail:${hash(ip)}`;

/** Khóa lưu trữ của một email/IP (dùng cho kiểm thử và dọn dữ liệu). */
export function signInThrottleKeys(email: string, ip: string) {
  return [keys(email).failures, keys(email).lock, ipKey(ip)];
}

/** IP client do reverse proxy tin cậy đặt; thiếu header thì gộp chung "local". */
export function clientIp(headers: Headers | undefined) {
  const forwarded = headers?.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers?.get("x-real-ip")?.trim() || "local";
}

async function read(key: string) {
  return db.rateLimit.findUnique({ where: { key } });
}

async function bump(key: string, now: number) {
  const current = await read(key);
  if (!current || now - Number(current.lastRequest) > WINDOW_MS) {
    // lastRequest giữ mốc bắt đầu cửa sổ đếm.
    await db.rateLimit.upsert({
      where: { key },
      create: { id: key, key, count: 1, lastRequest: BigInt(now) },
      update: { count: 1, lastRequest: BigInt(now) },
    });
    return 1;
  }
  const updated = await db.rateLimit.update({
    where: { key },
    data: { count: { increment: 1 } },
  });
  return updated.count;
}

export type SignInBlock = { retryAfterSeconds: number };

/** Trả về thời gian chờ nếu email hoặc IP đang bị tạm chặn. */
export async function checkSignInAllowed(
  email: string,
  ip: string,
  now = Date.now(),
): Promise<SignInBlock | null> {
  const lock = await read(keys(email).lock);
  // Khóa tài khoản: count = mức tái phạm, lastRequest = thời điểm hết khóa.
  if (lock && Number(lock.lastRequest) > now)
    return {
      retryAfterSeconds: Math.ceil((Number(lock.lastRequest) - now) / 1000),
    };
  const ipFailures = await read(ipKey(ip));
  if (
    ipFailures &&
    ipFailures.count >= M01_LIMITS.signInIpFailures &&
    now - Number(ipFailures.lastRequest) <= WINDOW_MS
  )
    return {
      retryAfterSeconds: Math.ceil(
        (Number(ipFailures.lastRequest) + WINDOW_MS - now) / 1000,
      ),
    };
  return null;
}

/** Ghi một lần sai; đủ ngưỡng thì khóa tạm, mức khóa tăng dần khi tái phạm. */
export async function recordSignInFailure(
  email: string,
  ip: string,
  now = Date.now(),
) {
  await bump(ipKey(ip), now);
  const { failures, lock } = keys(email);
  const count = await bump(failures, now);
  if (count < M01_LIMITS.signInFailures) return;
  const previous = await read(lock);
  const strike =
    previous && now - Number(previous.lastRequest) < STRIKE_RESET_MS
      ? previous.count + 1
      : 1;
  const until = now + Math.min(WINDOW_MS * 2 ** (strike - 1), MAX_LOCK_MS);
  await db.rateLimit.upsert({
    where: { key: lock },
    create: { id: lock, key: lock, count: strike, lastRequest: BigInt(until) },
    update: { count: strike, lastRequest: BigInt(until) },
  });
  await db.rateLimit.deleteMany({ where: { key: failures } });
}

/** Đăng nhập đúng: xóa bộ đếm lần sai (mức tái phạm vẫn giữ tới khi hết hạn). */
export async function clearSignInFailures(email: string) {
  await db.rateLimit.deleteMany({ where: { key: keys(email).failures } });
}
