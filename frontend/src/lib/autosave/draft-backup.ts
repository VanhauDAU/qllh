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
  /** Định danh bản nháp: hai bản nháp khác nhau có thể trùng số phiên bản. */
  generation?: string;
  /** Máy chủ từ chối nội dung này: mở lại thì chờ người dùng sửa, không gửi. */
  rejected?: boolean;
  savedAt: number;
};

/**
 * Phạm vi lúc màn hình mở. Callback trả lời muộn gửi kèm giá trị này để không
 * ghi vào bản sao của tài khoản vừa đăng nhập sau đó.
 */
export const currentDraftScope = () => scopePrefix;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Chế độ riêng tư / bị chặn cookie: không sao lưu được, không báo lỗi.
    return null;
  }
}

// Dữ liệu trợ giúp theo thiết bị vẫn dùng được trong phiên khi storage bị chặn.
const deviceMemory = new Map<string, DraftBackup<unknown>>();

function removeWhere(match: (key: string, store: Storage) => boolean) {
  const store = storage();
  if (!store) return;
  try {
    const keys: string[] = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key?.startsWith(PREFIX) && match(key, store)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    // Trình duyệt chặn thao tác với storage.
  }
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
  for (const [key, backup] of deviceMemory)
    if (now - backup.savedAt > MAX_AGE_MS) deviceMemory.delete(key);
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
  for (const key of deviceMemory.keys())
    if (!key.startsWith(prefix)) deviceMemory.delete(key);
  purgeExpiredDraftBackups();
}

export function readDraftBackup<T>(
  key: string,
  now = Date.now(),
): DraftBackup<T> | null {
  const store = storage();
  if (!store || !scopePrefix) return null;
  try {
    const raw = store.getItem(scopePrefix + key);
    const backup = parse<T>(raw, now);
    if (raw && !backup) store.removeItem(scopePrefix + key);
    return backup;
  } catch {
    return null;
  }
}

export function writeDraftBackup<T>(
  key: string,
  value: T,
  baseVersion: number,
  now = Date.now(),
  {
    scope,
    ...identity
  }: Pick<DraftBackup<T>, "generation" | "rejected"> & {
    scope?: string | null;
  } = {},
) {
  const store = storage();
  if (!store || !scopePrefix || (scope && scope !== scopePrefix)) return false;
  try {
    store.setItem(
      scopePrefix + key,
      JSON.stringify({ value, baseVersion, savedAt: now, ...identity }),
    );
    return true;
  } catch {
    // Hết dung lượng: caller vẫn có thể giữ bản trong bộ nhớ.
    return false;
  }
}

export function clearDraftBackup(key: string, scope?: string | null) {
  if (!scopePrefix || (scope && scope !== scopePrefix)) return;
  try {
    storage()?.removeItem(scopePrefix + key);
  } catch {
    // Trình duyệt chặn thao tác với storage.
  }
}

/** Xóa bản sao của tài khoản đang đăng nhập (tài khoản vừa bị khóa). */
export function clearScopedDraftBackups() {
  const prefix = scopePrefix;
  if (!prefix) return;
  removeWhere((key) => key.startsWith(prefix));
  for (const key of deviceMemory.keys())
    if (key.startsWith(prefix)) deviceMemory.delete(key);
}

/** Xóa mọi bản sao bản nháp (khi đăng xuất). */
export function clearDraftBackups() {
  removeWhere(() => true);
  deviceMemory.clear();
}

/** Cùng phạm vi, hạn dùng và vòng đời đăng xuất với bản sao nháp. */
export function readScopedDeviceData<T>(key: string, now = Date.now()) {
  if (!scopePrefix) return null;
  const scoped = scopePrefix + key;
  const memory = deviceMemory.get(scoped);
  if (memory && now - memory.savedAt <= MAX_AGE_MS)
    return memory as DraftBackup<T>;
  deviceMemory.delete(scoped);
  return readDraftBackup<T>(key, now);
}

export function writeScopedDeviceData<T>(
  key: string,
  value: T,
  savedAt = Date.now(),
) {
  if (!scopePrefix) return;
  const scoped = scopePrefix + key;
  if (writeDraftBackup(key, value, 0, savedAt)) deviceMemory.delete(scoped);
  else deviceMemory.set(scoped, { value, baseVersion: 0, savedAt });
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

/** Người dùng tự sửa được nội dung rồi lưu lại: không bỏ phần họ đã soạn. */
const CORRECTABLE = new Set([
  "VALIDATION_ERROR",
  "ASSIGNMENT_FILE_LIMIT",
  "GRADE_CONFIG_LOCKED",
  "GRADE_MODE_MISMATCH",
  "SCORE_OUT_OF_RANGE",
  "SUBMISSION_LIMIT",
  "HTTP_400",
  "HTTP_413",
  "HTTP_422",
]);
export const isCorrectableSaveError = (code: string) => CORRECTABLE.has(code);

/**
 * Máy chủ tạm không trả lời được: giữ nguyên màn đang mở kèm thông báo. Hết
 * phiên và mất quyền không thuộc nhóm này — dữ liệu phải ẩn đi.
 */
export const isOutageError = (code: string) =>
  code !== "UNAUTHENTICATED" && isTransientSaveError(code);
