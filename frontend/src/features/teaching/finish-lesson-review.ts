/**
 * Những gì giáo viên thấy khi xác nhận kết thúc buổi (Audit 06, D13). Sau khi
 * đọc lại từ máy chủ, khác bản này thì dừng và cho xem chỗ đổi.
 */
import {
  effectiveMark,
  type GridMatrix,
} from "@/features/m03/attendance/grid/grid-logic";
import type { Marks } from "@/features/m03/attendance/draft-merge";
import type { Mark } from "@/features/m03/attendance/status";
import {
  canSendFeedback,
  sameFeedback,
} from "@/features/m04/feedback/send-review";
import type {
  BoardStudent,
  FeedbackBoard,
  FeedbackContent,
} from "@/features/m04/feedback/types";

type ReviewStudent = {
  name: string;
  /** Điểm danh sẽ được lưu; null = ô đã lưu, kết thúc buổi không ghi nữa. */
  mark: Mark | null;
  content: FeedbackContent;
  /** Nhận xét sẽ được gửi nếu chọn gửi. */
  ready: boolean;
};
export type LessonReview = ReadonlyMap<string, ReviewStudent>;

export type ReviewChange = {
  membershipId: string;
  name: string;
  /** Vào hoặc rời danh sách của buổi. */
  roster: "added" | "removed" | null;
  /** Dấu điểm danh mới sẽ lưu, khi khác dấu đã thấy. */
  mark: Mark | null;
  /** Nội dung mới, khi khác bản đã thấy; `ready: false` = không gửi nữa. */
  feedback: (FeedbackContent & { ready: boolean }) | null;
};

const EMPTY: FeedbackContent = {
  rating: null,
  tags: [],
  customTags: [],
  message: "",
};

export function lessonReview(
  matrix: GridMatrix,
  lessonIndex: number,
  marks: Marks,
  board: FeedbackBoard,
  contentFor: (student: BoardStudent) => FeedbackContent,
): LessonReview {
  const students = new Map(board.students.map((s) => [s.membershipId, s]));
  const review = new Map<string, ReviewStudent>();
  for (const row of matrix.rows) {
    const cell = row.cells[lessonIndex];
    if (!cell?.eligible) continue;
    const student = students.get(row.membershipId);
    const content = student ? contentFor(student) : EMPTY;
    review.set(row.membershipId, {
      name: row.studentName,
      mark: cell.status
        ? null
        : effectiveMark(cell, marks[row.membershipId]).mark,
      content,
      ready: Boolean(student && canSendFeedback(student, content)),
    });
  }
  return review;
}

export function reviewChanges(
  before: LessonReview,
  after: LessonReview,
  { feedback }: { feedback: boolean },
): ReviewChange[] {
  const changes: ReviewChange[] = [];
  for (const [membershipId, now] of after) {
    const seen = before.get(membershipId);
    const mark = seen && now.mark !== seen.mark && seen.mark ? now.mark : null;
    const edited =
      feedback &&
      (now.ready || Boolean(seen?.ready)) &&
      !sameFeedback(now.content, seen?.content ?? EMPTY);
    if (seen && !mark && !edited) continue;
    changes.push({
      membershipId,
      name: now.name,
      roster: seen ? null : "added",
      mark: seen ? mark : now.mark,
      feedback: edited ? { ...now.content, ready: now.ready } : null,
    });
  }
  for (const [membershipId, seen] of before)
    if (!after.has(membershipId))
      changes.push({
        membershipId,
        name: seen.name,
        roster: "removed",
        mark: null,
        feedback: null,
      });
  return changes;
}
