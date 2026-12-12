import { parseMarks, sameMark, type Entry, type Marks } from "../draft-merge";
import type { Mark } from "../status";

export type { Entry };

export type GridCell = {
  lessonId: string;
  eligible: boolean;
  status: Mark | null;
  ineligibleReason: string | null;
  attendanceId: string | null;
  studentNote: string | null;
  lateMinutes: number | null;
  earlyLeaveMinutes: number | null;
  historical: boolean;
  absence: { status: "PENDING" | "APPROVED"; needsReconfirm: boolean } | null;
  pending: boolean;
};

export type GridLesson = {
  id: string;
  code: string;
  title: string | null;
  startsAt: string;
  endsAt: string;
  status: string;
  attendanceVersion: number;
  state: "open" | "upcoming" | "cancelled";
  pendingAbsences: number;
  draft: { payload: unknown; basedOnVersion: number; version: number } | null;
};

export type GridRow = {
  membershipId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  cells: GridCell[];
};

export type GridMatrix = {
  classroom: { id: string; name: string; code: string; status: string };
  now: string;
  lessons: GridLesson[];
  rows: GridRow[];
};

export type GridReportMatrix = Omit<GridMatrix, "rows"> & {
  rows: (GridRow & {
    rate: number | null;
    streak: number;
    warning: boolean;
    recorded: number;
    pending: number;
  })[];
  counts: {
    present: number;
    late: number;
    excused: number;
    unexcused: number;
    pending: number;
    paused: number;
    cancelled: number;
  };
  rate: number | null;
};

/** Phím tắt trên ô (Q11): Z có mặt, X muộn, V vắng không phép, C vắng có phép. */
export const KEY_TO_MARK: Record<string, Mark> = {
  z: "PRESENT",
  x: "LATE",
  v: "UNEXCUSED_ABSENCE",
  c: "EXCUSED_ABSENCE",
};
export const MARK_TO_KEY: Record<Mark, string> = {
  PRESENT: "Z",
  LATE: "X",
  UNEXCUSED_ABSENCE: "V",
  EXCUSED_ABSENCE: "C",
};

export function markForKey(key: string): Mark | null {
  return KEY_TO_MARK[key.toLowerCase()] ?? null;
}

export const WINDOW_SIZE = 12;

/**
 * Vị trí đầu của cửa sổ buổi mặc định: buổi gần nhất đã bắt đầu nằm gần mép
 * phải (còn thấy 2 buổi sắp tới), như bảng mẫu.
 */
export function defaultWindowStart(
  lessons: readonly Pick<GridLesson, "state">[],
  size = WINDOW_SIZE,
) {
  if (lessons.length <= size) return 0;
  let latest = -1;
  lessons.forEach((l, i) => {
    if (l.state !== "upcoming") latest = i;
  });
  const start = latest - (size - 3);
  return Math.max(0, Math.min(start, lessons.length - size));
}

/** Nháp của server chỉ có hiệu lực khi dựa trên đúng phiên bản điểm danh hiện tại. */
export function serverDraft(lesson: GridLesson): Marks {
  if (!lesson.draft || lesson.draft.basedOnVersion !== lesson.attendanceVersion)
    return {};
  return parseMarks(lesson.draft.payload);
}

/** Ô có thể ghi trên bảng: buổi đang mở, học viên trong roster. */
export function cellEditable(lesson: GridLesson, cell: GridCell) {
  return lesson.state === "open" && cell.eligible;
}

export type ColumnSummary = {
  eligible: number;
  saved: number;
  /** Ô giáo viên đã đổi khác mặc định nhưng chưa lưu (nháp). */
  drafted: number;
  /** Ô chưa lưu, đang lấy mặc định (Có mặt / Vắng có phép theo đơn đã duyệt). */
  defaulted: number;
  /** Buổi đã diễn ra và còn ô chưa lưu → có nút Lưu (luôn lưu được, Q03). */
  ready: boolean;
};

export function columnSummary(
  lesson: GridLesson,
  rows: readonly GridRow[],
  lessonIndex: number,
  draft: Record<string, Entry>,
): ColumnSummary {
  let eligible = 0,
    saved = 0,
    drafted = 0;
  for (const row of rows) {
    const cell = row.cells[lessonIndex];
    if (!cell || !cell.eligible) continue;
    eligible++;
    if (cell.status) saved++;
    else if (draft[row.membershipId]) drafted++;
  }
  return {
    eligible,
    saved,
    drafted,
    defaulted: eligible - saved - drafted,
    ready: lesson.state === "open" && eligible > 0 && saved < eligible,
  };
}

/**
 * Trạng thái mặc định của ô chưa lưu (luồng chuẩn, chốt 11/12/2026): Có mặt;
 * đơn báo vắng đã duyệt (không cần xác nhận lại) thì Vắng có phép.
 */
export function suggestedMark(cell: GridCell): Mark {
  return cell.absence?.status === "APPROVED" && !cell.absence.needsReconfirm
    ? "EXCUSED_ABSENCE"
    : "PRESENT";
}

/** Dấu đang có hiệu lực của ô: đã lưu → nháp → mặc định. */
export function effectiveMark(
  cell: GridCell,
  draft: Entry | null | undefined,
): { mark: Mark; source: "saved" | "draft" | "default" } {
  if (cell.status) return { mark: cell.status, source: "saved" };
  if (draft) return { mark: draft.status, source: "draft" };
  return { mark: suggestedMark(cell), source: "default" };
}

/** Dấu đang có hiệu lực của ô ở dạng đầy đủ (đã lưu → nháp → mặc định). */
export function effectiveEntry(
  membershipId: string,
  cell: GridCell,
  draft: Entry | null | undefined,
): Entry {
  if (!cell.status && draft) return draft;
  return {
    membershipId,
    status: cell.status ?? suggestedMark(cell),
    lateMinutes: cell.status === "LATE" ? cell.lateMinutes : null,
    earlyLeaveMinutes: cell.status ? cell.earlyLeaveMinutes : null,
    studentNote: cell.status ? cell.studentNote : null,
  };
}

/** Một ô hai nơi chấm khác nhau, để giáo viên so và chọn. */
export type ConflictItem = {
  membershipId: string;
  studentName: string;
  cell: GridCell;
  mine: Entry;
  theirs: Entry;
};

/**
 * Ô khác nhau giữa lựa chọn của máy này (`mine`, null = về mặc định) và bản
 * đang có hiệu lực. Bỏ ô đã giống nhau hoặc học viên không còn trong buổi.
 */
export function conflictItems(
  rows: readonly GridRow[],
  lessonIndex: number,
  mine: Readonly<Record<string, Entry | null>>,
  theirs: Marks,
): ConflictItem[] {
  return rows.flatMap((row) => {
    const cell = row.cells[lessonIndex];
    if (!cell?.eligible || !Object.hasOwn(mine, row.membershipId)) return [];
    const id = row.membershipId;
    const right = { ...effectiveEntry(id, cell, theirs[id]) };
    const left = {
      ...(mine[id] ?? effectiveEntry(id, { ...cell, status: null }, null)),
    };
    // Bảng không nhập phút về sớm: không coi là giáo viên đã chọn bỏ. Học viên
    // đã trong danh sách buổi thì lý do ngoại lệ không còn ý nghĩa so sánh.
    left.earlyLeaveMinutes ??= right.earlyLeaveMinutes;
    delete left.exceptionReason;
    delete right.exceptionReason;
    return sameMark(left, right)
      ? []
      : [
          {
            membershipId: id,
            studentName: row.studentName,
            cell,
            mine: left,
            theirs: right,
          },
        ];
  });
}

/**
 * Dữ liệu gửi `POST /lessons/[id]/attendance`: đủ roster (M03). Ô đã lưu gửi
 * lại đúng giá trị cũ (service bỏ qua, không cần lý do); ô đã đổi lấy nháp;
 * ô còn lại lấy mặc định. Vì vậy buổi đã diễn ra luôn lưu được.
 */
export function buildSaveEntries(
  rows: readonly GridRow[],
  lessonIndex: number,
  draft: Record<string, Entry>,
): Entry[] {
  const entries: Entry[] = [];
  for (const row of rows) {
    const cell = row.cells[lessonIndex];
    if (!cell || !cell.eligible) continue;
    if (cell.status) {
      entries.push({
        membershipId: row.membershipId,
        status: cell.status,
        lateMinutes: cell.status === "LATE" ? cell.lateMinutes : null,
        earlyLeaveMinutes: cell.earlyLeaveMinutes,
        studentNote: cell.studentNote,
      });
      continue;
    }
    const mark = draft[row.membershipId];
    entries.push(
      mark
        ? {
            ...mark,
            lateMinutes: mark.status === "LATE" ? mark.lateMinutes : null,
            studentNote: mark.studentNote?.trim() ? mark.studentNote : null,
          }
        : {
            membershipId: row.membershipId,
            status: suggestedMark(cell),
            lateMinutes: null,
            earlyLeaveMinutes: null,
            studentNote: null,
          },
    );
  }
  return entries;
}

/** Di chuyển ô bằng phím mũi tên trong lưới `rows × cols`. */
export function moveFocus(
  at: { row: number; col: number },
  key: string,
  rows: number,
  cols: number,
) {
  const next = { ...at };
  if (key === "ArrowUp") next.row = Math.max(0, at.row - 1);
  else if (key === "ArrowDown") next.row = Math.min(rows - 1, at.row + 1);
  else if (key === "ArrowLeft") next.col = Math.max(0, at.col - 1);
  else if (key === "ArrowRight") next.col = Math.min(cols - 1, at.col + 1);
  else return null;
  return next;
}
