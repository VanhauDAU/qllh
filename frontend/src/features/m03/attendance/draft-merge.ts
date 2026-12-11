import type { Mark } from "./status";

/** Một dấu điểm danh (nháp hoặc gửi lên khi lưu buổi) — cùng dạng API M03. */
export type Entry = {
  membershipId: string;
  status: Mark;
  lateMinutes: number | null;
  earlyLeaveMinutes: number | null;
  studentNote: string | null;
  /** Lý do thêm học viên vào buổi (ngoại lệ roster, chế độ "Buổi"). */
  exceptionReason?: string | null;
};

/** Dấu theo `membershipId`; không có = mặc định (chưa đổi gì). */
export type Marks = Record<string, Entry>;

/** So sánh theo nội dung: phút muộn chỉ tính khi Muộn, ghi chú trống = không có. */
export function sameMark(a: Entry | undefined, b: Entry | undefined) {
  if (!a || !b) return a === b;
  return (
    a.status === b.status &&
    (a.status !== "LATE" ||
      (a.lateMinutes ?? null) === (b.lateMinutes ?? null)) &&
    (a.earlyLeaveMinutes ?? null) === (b.earlyLeaveMinutes ?? null) &&
    (a.studentNote?.trim() || null) === (b.studentNote?.trim() || null) &&
    (a.exceptionReason ?? null) === (b.exceptionReason ?? null)
  );
}

/** Những học viên có dấu khác nhau giữa hai bản. */
export function changedIds(from: Marks, to: Marks) {
  return [...new Set([...Object.keys(from), ...Object.keys(to)])].filter(
    (id) => !sameMark(from[id], to[id]),
  );
}

/**
 * Gộp ba chiều theo TỪNG học viên (AUD3-01): `base` là bản cả hai cùng xuất
 * phát, `mine` bản trên máy này, `theirs` bản mới nhất của server.
 * - chỉ một bên đổi → lấy bên đã đổi;
 * - hai bên đổi giống nhau → giữ;
 * - hai bên đổi khác nhau → `conflicts`, tạm giữ dấu của máy này, giáo viên chọn.
 */
export function mergeMarks(base: Marks, mine: Marks, theirs: Marks) {
  const merged: Marks = { ...theirs };
  const conflicts: string[] = [];
  for (const id of changedIds(base, mine)) {
    if (!sameMark(base[id], theirs[id]) && !sameMark(mine[id], theirs[id]))
      conflicts.push(id);
    if (mine[id]) merged[id] = mine[id];
    else delete merged[id];
  }
  return { merged, conflicts };
}

/** Đọc `payload` nháp từ server; bỏ dòng sai dạng. */
export function parseMarks(payload: unknown): Marks {
  if (!payload || typeof payload !== "object") return {};
  const out: Marks = {};
  for (const [id, raw] of Object.entries(payload as Record<string, unknown>)) {
    const e = raw as Partial<Entry> | null;
    if (!e || typeof e.status !== "string") continue;
    out[id] = {
      membershipId: id,
      status: e.status as Mark,
      lateMinutes: e.lateMinutes ?? null,
      earlyLeaveMinutes: e.earlyLeaveMinutes ?? null,
      studentNote: e.studentNote ?? null,
      ...(e.exceptionReason ? { exceptionReason: e.exceptionReason } : {}),
    };
  }
  return out;
}

/**
 * Bản sao trên máy của nháp một buổi (`@/lib/autosave/draft-backup`) — chung
 * cho chế độ Bảng, chế độ Buổi và tab Nhận xét nên đổi màn vẫn thấy.
 */
export type LocalDraft = {
  /** `attendanceVersion` của buổi lúc chấm. */
  version: number;
  /** Phiên bản nháp trên server mà `base` mô tả (0 = chưa có nháp). */
  draftVersion: number;
  /** Nháp server mà máy này đã thấy: gốc để gộp khi thiết bị khác cũng lưu. */
  base: Marks;
  entries: Marks;
};
/** Lựa chọn chưa lưu còn giữ sau khi buổi được lưu ở nơi khác. */
export type KeptMarks = {
  /** `attendanceVersion` lúc chấm: chỉ so khi đã tải bản mới hơn. */
  version: number;
  /** null = giáo viên đưa ô về mặc định. */
  marks: Record<string, Entry | null>;
};
export const draftKey = (lessonId: string) => `attendance:${lessonId}`;
export const keptKey = (lessonId: string) => `attendance-kept:${lessonId}`;

export type RemoteDraft = { version: number; marks: Marks };

/**
 * Nháp mới nhất trong lỗi `ATTENDANCE_DRAFT_STALE`. Nháp dựa trên phiên bản
 * điểm danh cũ không còn hiệu lực: coi như trống.
 */
export function remoteDraft(
  details: Record<string, unknown> | undefined,
  attendanceVersion: number,
): RemoteDraft {
  return {
    version: typeof details?.version === "number" ? details.version : 0,
    marks:
      details?.basedOnVersion === attendanceVersion
        ? parseMarks(details.payload)
        : {},
  };
}
