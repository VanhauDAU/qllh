/**
 * Hạn nộp M05 (thiết kế mục 8.4) — hàm thuần, dùng chung service, giao diện và
 * test; bản SQL tương đương nằm trong migration `m05_foundation`. Service luôn
 * truyền `dbNow(tx)`, không dùng giờ máy khách để quyết định.
 *
 * "Lượt" = cả bài khi không có yêu cầu nộp lại; = yêu cầu nộp lại khi đang mở.
 */

type When = Date | string;
const ms = (value: When) => new Date(value).getTime();

export type DeadlineState = {
  workspaceStatus: string;
  classStatus: string;
  membershipStatus: string;
  assignment: {
    status: string;
    dueAt: When | null;
    allowLate: boolean;
  };
  target: { individualDueAt: When | null; revokedAt: When | null };
  /** Yêu cầu nộp lại đang `OPEN` (null khi không có). */
  openResubmit: { dueAt: When | null } | null;
  /** Đã có lần nộp trong lượt hiện tại. */
  submittedInTurn: boolean;
  /** Lần nộp hiện hành của lượt này đã có kết quả được trả (Q04). */
  returnedInTurn: boolean;
  replacementCount: number;
  maxReplacements: number;
};

/** Hạn hiệu lực: nộp lại đang mở → hạn riêng → hạn chung; null = không hạn. */
export function effectiveDue(
  target: { individualDueAt: When | null },
  assignment: { dueAt: When | null },
  openResubmit: { dueAt: When | null } | null,
): Date | null {
  const value = openResubmit
    ? openResubmit.dueAt
    : (target.individualDueAt ?? assignment.dueAt);
  return value === null ? null : new Date(value);
}

export type SubmitBlockReason =
  | "WORKSPACE_LOCKED"
  | "CLASS_NOT_ACTIVE"
  | "MEMBER_NOT_ACTIVE"
  | "TARGET_REVOKED"
  | "ASSIGNMENT_CLOSED"
  | "DEADLINE_PASSED"
  | "ALREADY_SUBMITTED_LATE"
  | "RETURNED_NEEDS_RESUBMIT"
  | "REPLACEMENT_LIMIT"
  | "QUIZ_ATTEMPT_LIMIT"
  | "QUIZ_TIME_EXPIRED";

export type SubmitDecision =
  | { allowed: true; late: boolean; replaces: boolean; reason: null }
  | { allowed: false; late: false; replaces: false; reason: SubmitBlockReason };

const blocked = (reason: SubmitBlockReason): SubmitDecision => ({
  allowed: false,
  late: false,
  replaces: false,
  reason,
});

/** Học viên có nộp (hoặc thay bài) được lúc `now` không, và có tính muộn không. */
export function canSubmit(state: DeadlineState, now: Date): SubmitDecision {
  if (state.workspaceStatus !== "ACTIVE") return blocked("WORKSPACE_LOCKED");
  if (state.target.revokedAt !== null) return blocked("TARGET_REVOKED");
  if (state.membershipStatus !== "ACTIVE") return blocked("MEMBER_NOT_ACTIVE");
  if (state.classStatus !== "ACTIVE") return blocked("CLASS_NOT_ACTIVE");
  if (state.assignment.status !== "PUBLISHED")
    return blocked("ASSIGNMENT_CLOSED");

  const due = effectiveDue(state.target, state.assignment, state.openResubmit);
  const onTime = due === null || now.getTime() <= due.getTime();
  if (!state.submittedInTurn) {
    if (onTime)
      return { allowed: true, late: false, replaces: false, reason: null };
    return state.assignment.allowLate
      ? { allowed: true, late: true, replaces: false, reason: null }
      : blocked("DEADLINE_PASSED");
  }
  // Thay bài: chỉ trong hạn, chưa trả kết quả, chưa quá số lần.
  if (state.returnedInTurn) return blocked("RETURNED_NEEDS_RESUBMIT");
  if (!onTime)
    return blocked(
      state.assignment.allowLate ? "ALREADY_SUBMITTED_LATE" : "DEADLINE_PASSED",
    );
  if (state.replacementCount >= state.maxReplacements)
    return blocked("REPLACEMENT_LIMIT");
  return { allowed: true, late: false, replaces: true, reason: null };
}

/** Quá hạn mà chưa nộp trong lượt. Bài không hạn không bao giờ quá hạn. */
export function isOverdue(
  state: Pick<
    DeadlineState,
    "assignment" | "target" | "openResubmit" | "submittedInTurn"
  >,
  now: Date,
) {
  const due = effectiveDue(state.target, state.assignment, state.openResubmit);
  return (
    due !== null && now.getTime() > due.getTime() && !state.submittedInTurn
  );
}

/**
 * Nhãn trạng thái của một học viên với một bài (giao diện dịch
 * `m05SubmissionState_*`). Chưa nộp/chưa chấm luôn là chữ, không bao giờ là 0.
 */
export const submissionLabels = [
  "NOT_ASSIGNED",
  "NOT_SUBMITTED",
  "OVERDUE",
  "SUBMITTED",
  "SUBMITTED_LATE",
  "RESUBMIT",
  "RETURNED",
] as const;
export type SubmissionLabel = (typeof submissionLabels)[number];

export function submissionLabel(
  state: Pick<
    DeadlineState,
    "assignment" | "target" | "openResubmit" | "submittedInTurn"
  > & {
    /** Lần nộp hiện hành đến muộn. */
    late: boolean;
    /** Lần nộp hiện hành đã có kết quả được trả. */
    returned: boolean;
  },
  now: Date,
): SubmissionLabel {
  if (state.target.revokedAt !== null) return "NOT_ASSIGNED";
  if (state.openResubmit && !state.submittedInTurn) return "RESUBMIT";
  if (!state.submittedInTurn)
    return isOverdue(state, now) ? "OVERDUE" : "NOT_SUBMITTED";
  if (state.returned) return "RETURNED";
  return state.late ? "SUBMITTED_LATE" : "SUBMITTED";
}

/** Hạn mới phải ở tương lai; null = bỏ hạn. */
export function dueIsFuture(due: When | null, now: Date) {
  return due === null || ms(due) > now.getTime();
}

export type QuizRun = {
  settings: import("./m05-quiz").QuizAssessment;
  submitted: number;
  expiresAt: string | null;
};

export function quizRunDecision(
  state: DeadlineState,
  now: Date,
  run:
    | (Omit<QuizRun, "settings"> & {
        settings: Pick<QuizRun["settings"], "attempts">;
      })
    | null,
  finalize = false,
): SubmitDecision {
  if (!run) return canSubmit(state, now);
  const expired = run.expiresAt ? new Date(run.expiresAt) : null;
  const evaluation = finalize && expired && now > expired ? expired : now;
  const counted = run.settings.attempts !== null;
  const decision = canSubmit(
    counted
      ? { ...state, submittedInTurn: false, returnedInTurn: false }
      : state,
    evaluation,
  );
  if (!decision.allowed) return decision;
  if (
    !state.openResubmit &&
    run.settings.attempts !== null &&
    run.submitted >= run.settings.attempts
  )
    return blocked("QUIZ_ATTEMPT_LIMIT");
  if (!finalize && run.expiresAt && now.getTime() > ms(run.expiresAt))
    return blocked("QUIZ_TIME_EXPIRED");
  return decision;
}
