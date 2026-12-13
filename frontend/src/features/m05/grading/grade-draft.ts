import type { QuizMarks } from "@qllh/domain";
import type { SaveStatus } from "@/lib/autosave/use-versioned-autosave";
import type { Attempt } from "./resources";

/** Lần nộp chưa có bản chấm nào. */
export const NEW_GRADE = "new";
const RETURNED = ":returned";

export function gradeValue(attempt: Attempt) {
  const grade = attempt.grades[0];
  const marks: QuizMarks = dataMarks(attempt);
  const complete = attempt.quiz?.questions.every(({ id }) =>
    Object.hasOwn(marks, id),
  );
  return {
    ...(attempt.quiz ? { quizMarks: marks } : {}),
    score:
      grade?.score ??
      (complete
        ? String(
            Object.values(marks).reduce((sum, mark) => sum + mark.points, 0) /
              100,
          )
        : ""),
    passed: grade?.passed ?? null,
    feedback: grade?.feedback ?? "",
  };
}

function dataMarks(attempt: Attempt): QuizMarks {
  return (
    attempt.grades[0]?.quizMarks ??
    Object.fromEntries(
      Object.entries(attempt.quizAutoScores ?? {}).flatMap(([id, points]) =>
        points === null ? [] : [[id, { points, feedback: "", reason: "" }]],
      ),
    )
  );
}

/**
 * Bản chấm mới nhất kèm định danh cho cơ chế tự lưu. Bản đã trả mang định danh
 * khác bản nháp cùng mã: phần soạn dở không được ghi lên kết quả học viên đã
 * thấy, cũng không tự chuyển sang bản sửa sau đó (Audit 06, M05R-02).
 */
export function toVersionedGrade(attempt: Attempt) {
  const grade = attempt.grades[0];
  return {
    value: gradeValue(attempt),
    version: grade?.version ?? 0,
    generation: !grade
      ? NEW_GRADE
      : grade.state === "DRAFT"
        ? grade.id
        : grade.id + RETURNED,
  };
}

/** `null`: tạo bản chấm đầu tiên; `undefined`: bản này không còn sửa được. */
export function draftGradeId(generation: string | undefined) {
  if (!generation || generation === NEW_GRADE) return null;
  return generation.endsWith(RETURNED) ? undefined : generation;
}

const ORDER = ["conflict", "error", "saving", "pending", "saved"] as const;

/** Điểm và ghi chú riêng lưu độc lập: báo trạng thái cần chú ý hơn. */
export const worstSaveStatus = (
  ...statuses: Array<SaveStatus | null>
): SaveStatus | null =>
  ORDER.find((status) => statuses.includes(status)) ?? null;
