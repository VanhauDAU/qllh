/**
 * Điểm M05 (thiết kế mục 8.10, M05-D09/D10) — hàm thuần, không zod. Điểm lưu
 * `Decimal(7,2)`; ở đây nhận/trả số hoặc chuỗi thập phân của Prisma.
 */

export const gradeModes = ["NUMERIC", "FEEDBACK_ONLY", "PASS_FAIL"] as const;
export type GradeMode = (typeof gradeModes)[number];

/** Trần thang điểm (Admin chỉ hạ qua `grading.max_score_limit`). */
export const MAX_SCORE_CEILING = 1000;

type Decimalish = number | string | { toString(): string };
const num = (value: Decimalish) => Number(value.toString());

/** Tối đa 2 chữ số thập phân (so trên số nguyên phần trăm, tránh sai số nhị phân). */
export function hasTwoDecimals(value: number) {
  return (
    Number.isFinite(value) &&
    Math.abs(value * 100 - Math.round(value * 100)) < 1e-6
  );
}

export type GradeConfig = {
  mode: GradeMode;
  maxScore: Decimalish | null;
};
export type GradeInput = {
  score?: Decimalish | null;
  passed?: boolean | null;
  feedback?: string | null;
};
export type GradeProblem =
  | { code: "SCORE_OUT_OF_RANGE"; maxScore: number }
  | { code: "GRADE_INCOMPLETE"; missing: "SCORE" | "PASSED" | "FEEDBACK" }
  | { code: "GRADE_MODE_MISMATCH" };

/** Thang hợp lệ với chế độ: `NUMERIC` cần 0 < thang ≤ trần; chế độ khác để trống. */
export function validGradeConfig(
  config: GradeConfig,
  limit: number = MAX_SCORE_CEILING,
) {
  if (config.mode !== "NUMERIC") return config.maxScore === null;
  if (config.maxScore === null) return false;
  const max = num(config.maxScore);
  return (
    max > 0 && max <= Math.min(limit, MAX_SCORE_CEILING) && hasTwoDecimals(max)
  );
}

/**
 * Kiểm kết quả theo chế độ. `complete: false` (tự lưu nháp) chỉ chặn giá trị
 * sai; `complete: true` (trả kết quả) đòi đủ phần bắt buộc. null = hợp lệ.
 */
export function validateGrade(
  config: GradeConfig,
  input: GradeInput,
  options: { complete: boolean } = { complete: true },
): GradeProblem | null {
  const score = input.score ?? null;
  const passed = input.passed ?? null;
  const hasFeedback = Boolean(input.feedback?.trim());
  if (config.mode !== "NUMERIC" && score !== null)
    return { code: "GRADE_MODE_MISMATCH" };
  if (config.mode !== "PASS_FAIL" && passed !== null)
    return { code: "GRADE_MODE_MISMATCH" };
  if (config.mode === "NUMERIC") {
    const max = config.maxScore === null ? 0 : num(config.maxScore);
    if (score !== null) {
      const value = num(score);
      if (!hasTwoDecimals(value) || value < 0 || value > max)
        return { code: "SCORE_OUT_OF_RANGE", maxScore: max };
    } else if (options.complete)
      return { code: "GRADE_INCOMPLETE", missing: "SCORE" };
  }
  if (!options.complete) return null;
  if (config.mode === "PASS_FAIL" && passed === null)
    return { code: "GRADE_INCOMPLETE", missing: "PASSED" };
  if (config.mode === "FEEDBACK_ONLY" && !hasFeedback)
    return { code: "GRADE_INCOMPLETE", missing: "FEEDBACK" };
  return null;
}

export type GradedAttempt<G extends { number: number; state: string }> = {
  number: number;
  state: string;
  grades: readonly G[];
};

/**
 * Điểm chính thức: bản `RETURNED` có số lớn nhất của lần nộp mới nhất (đang
 * hiệu lực hoặc được giữ) có bản đã trả. Nháp và lần bị thay không bao giờ
 * được chọn. Cùng thuật toán với hàm SQL `m05_official_grade_id`.
 */
export function officialGrade<
  G extends {
    number: number;
    state: string;
    score?: Decimalish | null;
    maxScore?: Decimalish | null;
  },
>(
  attempts: readonly GradedAttempt<G>[],
  policy: "LAST" | "HIGHEST" | "FIRST" = "LAST",
): G | null {
  const returned = attempts
    .filter((row) => row.state === "SUBMITTED" || row.state === "RETAINED")
    .sort((a, b) =>
      policy === "FIRST" ? a.number - b.number : b.number - a.number,
    )
    .flatMap((attempt) =>
      attempt.grades
        .filter((grade) => grade.state === "RETURNED")
        .sort((a, b) => b.number - a.number)
        .slice(0, 1),
    );
  if (policy !== "HIGHEST") return returned[0] ?? null;
  function ratio(grade: G) {
    return grade.score != null &&
      grade.maxScore != null &&
      num(grade.maxScore) > 0
      ? num(grade.score) / num(grade.maxScore)
      : -1;
  }
  return returned.reduce<G | null>(
    (best, grade) => (!best || ratio(grade) > ratio(best) ? grade : best),
    null,
  );
}

/** Số gọn: bỏ số 0 thừa ("8.50" → "8.5"), không làm tròn. */
export function formatScore(value: Decimalish) {
  return String(Math.round(num(value) * 100) / 100);
}

/**
 * Phần hiển thị không phụ thuộc ngôn ngữ. Giao diện dịch `PASSED`/`FAILED`/
 * `COMMENTED`; điểm luôn kèm thang ("8/10") vì các bài có thể khác thang.
 */
export function formatGrade(grade: {
  mode: GradeMode;
  score: Decimalish | null;
  maxScore: Decimalish | null;
  passed: boolean | null;
}):
  | { kind: "SCORE"; text: string }
  | { kind: "PASSED" }
  | { kind: "FAILED" }
  | { kind: "COMMENTED" } {
  if (grade.mode === "NUMERIC" && grade.score !== null && grade.maxScore)
    return {
      kind: "SCORE",
      text: `${formatScore(grade.score)}/${formatScore(grade.maxScore)}`,
    };
  if (grade.mode === "PASS_FAIL" && grade.passed !== null)
    return { kind: grade.passed ? "PASSED" : "FAILED" };
  return { kind: "COMMENTED" };
}

/** Một lần gọi trả tối đa từng này bài; giao diện tự chia lô và báo tiến độ. */
export const BULK_RETURN_CHUNK = 25;
/**
 * Kết quả của một mục mà máy chủ không xác nhận được (lỗi hạ tầng giữa chừng).
 * Không có nghĩa là chưa trả: gửi lại cùng `Idempotency-Key` để biết chắc.
 */
export const RETURN_UNCONFIRMED = "RETURN_UNCONFIRMED";
export type BulkReturnResult = {
  id: string;
  ok: boolean;
  reason: string | null;
};
