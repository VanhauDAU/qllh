/**
 * Bản sao bản nháp chưa lên server, lưu trong trình duyệt (localStorage).
 *
 * Dùng khi mất mạng mà người dùng chuyển trang trong app: điều hướng phía
 * client không có `beforeunload`, lượt lưu cuối cũng không tới server, nên
 * phần đang soạn sẽ mất nếu chỉ nằm trong bộ nhớ component. Bản sao chỉ tồn tại
 * khi còn thay đổi chưa lưu: lưu thành công hoặc người dùng chọn bản đã lưu thì
 * xóa ngay.
 *
 * Quyền riêng tư (AUD3-03):
 * - Khóa gắn workspace + tài khoản: `qllh:draft:<workspaceId>:<userId>:<khóa>`.
 *   Phạm vi do khung cổng đặt (`DraftScope`) theo phiên server đã xác thực;
 *   chưa có phạm vi thì KHÔNG đọc/ghi gì.
 * - Vào cổng bằng tài khoản khác: xóa hết bản sao của tài khoản trước.
 * - Hết phiên: giữ lại để chính người đó đăng nhập lại và lưu tiếp.
 * - Đăng xuất, tài khoản bị khóa: xóa (`clearDraftBackups`,
 *   `clearScopedDraftBackups`). Quá 7 ngày: tự xóa khi mở app/trang đăng nhập.
 * - Nơi dùng chỉ khôi phục sau khi server đã trả dữ liệu của đúng buổi/lớp đó
 *   (tức còn quyền xem); lưu lại vẫn do service kiểm tra quyền.
 */
const PREFIX = "qllh:draft:";
/** Bản sao quá cũ coi như bỏ (người dùng đã quên, dễ gây xung đột khó hiểu). */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type DraftScopeIds = { userId: string; workspaceId: string | null };

/** Tiền tố khóa của người đang đăng nhập; null = chưa xác định, không sao lưu. */
let scopePrefix: string | null = null;

export type DraftBackup<T> = {
  value: T;
  /** Phiên bản server mà bản nháp dựa trên (`expectedVersion` khi gửi lại). */
  baseVersion: number;
  savedAt: number;
};

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Chế độ riêng tư / bị chặn cookie: không sao lưu được, không báo lỗi.
    return null;
  }
}

function removeWhere(match: (key: string, store: Storage) => boolean) {
  const store = storage();
  if (!store) return;
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(PREFIX) && match(key, store)) keys.push(key);
  }
  keys.forEach((key) => store.removeItem(key));
}

function parse<T>(raw: string | null, now: number): DraftBackup<T> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DraftBackup<T>;
    return typeof parsed?.baseVersion === "number" &&
      typeof parsed.savedAt === "number" &&
      now - parsed.savedAt <= MAX_AGE_MS
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/** Xóa bản sao quá hạn/hỏng của mọi tài khoản (mở app, mở trang đăng nhập). */
export function purgeExpiredDraftBackups(now = Date.now()) {
  removeWhere((key, store) => !parse(store.getItem(key), now));
}

/**
 * Đặt phạm vi theo tài khoản đang đăng nhập và xóa bản sao của tài khoản khác
 * (kể cả khóa kiểu cũ chưa gắn tài khoản: không biết của ai thì không giữ).
 */
export function activateDraftScope({ userId, workspaceId }: DraftScopeIds) {
  if (typeof window === "undefined") return;
  const prefix = `${PREFIX}${workspaceId ?? "-"}:${userId}:`;
  scopePrefix = prefix;
  removeWhere((key) => !key.startsWith(prefix));
  purgeExpiredDraftBackups();
}

export function readDraftBackup<T>(
  key: string,
  now = Date.now(),
): DraftBackup<T> | null {
  const store = storage();
  if (!store || !scopePrefix) return null;
  const raw = store.getItem(scopePrefix + key);
  const backup = parse<T>(raw, now);
  if (raw && !backup) store.removeItem(scopePrefix + key);
  return backup;
}

export function writeDraftBackup<T>(
  key: string,
  value: T,
  baseVersion: number,
  now = Date.now(),
) {
  const store = storage();
  if (!store || !scopePrefix) return;
  try {
    store.setItem(
      scopePrefix + key,
      JSON.stringify({ value, baseVersion, savedAt: now }),
    );
  } catch {
    // Hết dung lượng: vẫn còn bản trong bộ nhớ và cảnh báo khi đóng trang.
  }
}

export function clearDraftBackup(key: string) {
  if (scopePrefix) storage()?.removeItem(scopePrefix + key);
}

/** Xóa bản sao của tài khoản đang đăng nhập (tài khoản vừa bị khóa). */
export function clearScopedDraftBackups() {
  const prefix = scopePrefix;
  if (prefix) removeWhere((key) => key.startsWith(prefix));
}

/** Xóa mọi bản sao bản nháp (khi đăng xuất). */
export function clearDraftBackups() {
  removeWhere(() => true);
}

/**
 * Lỗi gửi lại được: mất mạng, máy chủ lỗi/quá tải/bảo trì, hoặc hết phiên đăng
 * nhập (đăng nhập lại là lưu tiếp được) — giữ bản sao. Lỗi khác (hết quyền, tài
 * khoản bị khóa, buổi đã đóng, dữ liệu sai) gửi lại cũng không được — bỏ bản
 * sao để không thử lại mãi mỗi lần mở trang.
 */
export function isTransientSaveError(code: string) {
  return (
    code === "NETWORK_ERROR" ||
    code === "INTERNAL_ERROR" ||
    code === "MAINTENANCE_MODE" ||
    code === "UNAUTHENTICATED" ||
    code === "RATE_LIMITED" ||
    code === "HTTP_429" ||
    /^HTTP_5\d\d$/.test(code)
  );
}
