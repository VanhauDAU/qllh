/**
 * Bản sao bản nháp chưa lên server, lưu trong trình duyệt (localStorage).
 *
 * Dùng khi mất mạng mà người dùng chuyển trang trong app: điều hướng phía
 * client không có `beforeunload`, lượt lưu cuối cũng không tới server, nên
 * phần đang soạn sẽ mất nếu chỉ nằm trong bộ nhớ component. Bản sao chỉ tồn tại
 * khi còn thay đổi chưa lưu: lưu thành công hoặc người dùng chọn bản đã lưu thì
 * xóa ngay. Đăng xuất xóa toàn bộ (`clearDraftBackups`) để máy dùng chung không
 * còn nội dung của người trước.
 */
const PREFIX = "qllh:draft:";
/** Bản sao quá cũ coi như bỏ (người dùng đã quên, dễ gây xung đột khó hiểu). */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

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

export function readDraftBackup<T>(
  key: string,
  now = Date.now(),
): DraftBackup<T> | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DraftBackup<T>;
    if (
      typeof parsed?.baseVersion !== "number" ||
      typeof parsed.savedAt !== "number" ||
      now - parsed.savedAt > MAX_AGE_MS
    ) {
      store.removeItem(PREFIX + key);
      return null;
    }
    return parsed;
  } catch {
    store.removeItem(PREFIX + key);
    return null;
  }
}

export function writeDraftBackup<T>(
  key: string,
  value: T,
  baseVersion: number,
  now = Date.now(),
) {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(
      PREFIX + key,
      JSON.stringify({ value, baseVersion, savedAt: now }),
    );
  } catch {
    // Hết dung lượng: vẫn còn bản trong bộ nhớ và cảnh báo khi đóng trang.
  }
}

export function clearDraftBackup(key: string) {
  storage()?.removeItem(PREFIX + key);
}

/** Xóa mọi bản sao bản nháp (khi đăng xuất). */
export function clearDraftBackups() {
  const store = storage();
  if (!store) return;
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  keys.forEach((key) => store.removeItem(key));
}

/** Mọi bản sao có khóa bắt đầu bằng `prefix` (ví dụ mọi buổi điểm danh). */
export function listDraftBackups<T>(
  prefix: string,
  now = Date.now(),
): { key: string; backup: DraftBackup<T> }[] {
  const store = storage();
  if (!store) return [];
  const keys: string[] = [];
  for (let index = 0; index < store.length; index += 1) {
    const key = store.key(index);
    if (key?.startsWith(PREFIX + prefix)) keys.push(key.slice(PREFIX.length));
  }
  return keys.flatMap((key) => {
    const backup = readDraftBackup<T>(key, now);
    return backup ? [{ key, backup }] : [];
  });
}

/**
 * Lỗi tạm thời (mất mạng, máy chủ lỗi/quá tải): giữ bản sao để gửi lại. Lỗi
 * khác (hết quyền, buổi đã đóng, dữ liệu sai) gửi lại cũng không được — bỏ bản
 * sao để không thử lại mãi mỗi lần mở trang.
 */
export function isTransientSaveError(code: string) {
  return (
    code === "NETWORK_ERROR" ||
    code === "RATE_LIMITED" ||
    code === "HTTP_429" ||
    /^HTTP_5\d\d$/.test(code)
  );
}
