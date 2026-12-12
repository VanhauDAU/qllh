/**
 * Giáo viên chỉ gửi đúng nội dung đã xem (Audit 06, D13): chốt nội dung lúc xác
 * nhận, lưu nháp, đọc lại rồi so. So nội dung chứ không so phiên bản, vì chính
 * lần lưu nháp của mình cũng làm tăng phiên bản.
 */
import { feedbackSendable, feedbackState } from "@qllh/domain/client";
import type { BoardStudent, FeedbackBoard, FeedbackContent } from "./types";

export type ConfirmedFeedback = {
  membershipId: string;
  studentName: string;
  content: FeedbackContent;
};

export type SendItem = { membershipId: string; expectedVersion: number };

const contentKey = ({ rating, tags, customTags, message }: FeedbackContent) =>
  // Máy chủ cắt khoảng trắng của thẻ tự nhập khi lưu.
  JSON.stringify([rating, tags, customTags.map((tag) => tag.trim()), message]);

export const sameFeedback = (a: FeedbackContent, b: FeedbackContent) =>
  contentKey(a) === contentKey(b);

export function canSendFeedback(
  student: BoardStudent,
  content: FeedbackContent,
) {
  return (
    student.eligible &&
    feedbackSendable(
      feedbackState(content, student.feedback.sent),
      content.rating,
    )
  );
}

export function confirmFeedback(
  students: readonly BoardStudent[],
  contentFor: (student: BoardStudent) => FeedbackContent,
): ConfirmedFeedback[] {
  return students.map((student) => {
    const { rating, tags, customTags, message } = contentFor(student);
    return {
      membershipId: student.membershipId,
      studentName: student.studentName,
      content: { rating, tags, customTags, message },
    };
  });
}

/** Mục gửi được và tên học viên có nội dung khác bản đã xác nhận. */
export function prepareFeedbackSend(
  confirmed: readonly ConfirmedFeedback[],
  board: FeedbackBoard,
) {
  const students = new Map(board.students.map((s) => [s.membershipId, s]));
  const changed: string[] = [];
  const items: SendItem[] = [];
  for (const { membershipId, studentName, content } of confirmed) {
    const student = students.get(membershipId);
    if (!student?.eligible || !sameFeedback(content, student.feedback))
      changed.push(studentName);
    else if (canSendFeedback(student, student.feedback))
      items.push({ membershipId, expectedVersion: student.feedback.version });
  }
  return { changed, items };
}
