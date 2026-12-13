/**
 * Học viên ĐỌC (M05-D11, thiết kế 8.14): chỉ qua hàm SQL SECURITY DEFINER, chạy
 * trong `studentReadTransaction` hoặc `memberTransaction`. Hàm tự lọc tài khoản,
 * workspace, trạng thái membership và lớp; bài không được giao → không có hàng
 * (route trả 404). `membershipId: null` = mọi lớp của học viên.
 */
import type { Prisma } from "@qllh/database";
import type {
  AssignmentChangeKind,
  AssignmentKind,
  AssignmentStatus,
  AttemptStatus,
  ClassStatus,
  CompletionMode,
  DeadlineState,
  ExternalProvider,
  FormatGroup,
  GradeDisputeStatus,
  GradeMode,
  M05Link,
  MembershipStatus,
  SubmissionForm,
} from "@qllh/domain";

type Tx = Prisma.TransactionClient;

export type MemberReadMode = "NONE" | "FULL" | "RESULTS" | "SUBMITTED";

/** Bản TypeScript của `m05_member_scope` để test cùng một bảng ca. */
export function memberReadMode(input: {
  membershipStatus: MembershipStatus;
  completionMode: CompletionMode | null;
  userActive: boolean;
  workspaceActive: boolean;
}): MemberReadMode {
  if (!input.userActive || !input.workspaceActive) return "NONE";
  if (
    input.membershipStatus === "ACTIVE" ||
    input.membershipStatus === "PAUSED"
  )
    return "FULL";
  if (input.membershipStatus === "COMPLETED")
    return input.completionMode === "MATERIALS_AND_RESULTS"
      ? "FULL"
      : "RESULTS";
  return "SUBMITTED";
}

export type MemberAssignmentRow = {
  assignmentId: string;
  targetId: string;
  membershipId: string;
  classId: string;
  className: string;
  timezone: string;
  membershipStatus: MembershipStatus;
  classStatus: ClassStatus;
  lessonId: string | null;
  code: string;
  title: string;
  kind: AssignmentKind;
  status: AssignmentStatus;
  allowedForms: SubmissionForm[];
  gradeMode: GradeMode;
  maxScore: Prisma.Decimal | null;
  allowLate: boolean;
  dueAt: Date | null;
  individualDueAt: Date | null;
  assignedAt: Date;
  publishedAt: Date;
  /** false: chỉ còn tiêu đề, bài nộp và kết quả (Q12). */
  contentReadable: boolean;
  resubmitRequestId: string | null;
  resubmitDueAt: Date | null;
  resubmitReason: string | null;
  submissionCode: string | null;
  hasDraft: boolean;
  replacementCount: number;
  currentAttemptId: string | null;
  currentNumber: number | null;
  currentState: AttemptStatus | null;
  submittedAt: Date | null;
  late: boolean;
  /** Lần nộp hiện hành đã có kết quả được trả. */
  currentReturned: boolean;
  /** Có bản đề "đổi yêu cầu" mới hơn bản mà lần nộp hiện hành ghim. */
  changedAfterSubmit: boolean;
  /** Điểm chính thức (mục 8.10); null = chưa có kết quả nào được trả. */
  gradeId: string | null;
  officialMode: GradeMode | null;
  officialScore: Prisma.Decimal | null;
  officialMaxScore: Prisma.Decimal | null;
  officialPassed: boolean | null;
  officialReturnedAt: Date | null;
};

/**
 * Prisma trả mảng enum của hàm SQL dưới dạng chuỗi `{TEXT,FILE}`. Đổi về mảng
 * để `length`/`includes` không đếm ký tự (bài tương tác không có hình thức nộp
 * thêm trả về `{}`).
 */
export function submissionForms(value: unknown): SubmissionForm[] {
  if (Array.isArray(value)) return value as SubmissionForm[];
  if (typeof value !== "string") return [];
  return value
    .replace(/^\{|\}$/gu, "")
    .split(",")
    .map((item) => item.trim().replace(/^"|"$/gu, ""))
    .filter(Boolean) as SubmissionForm[];
}

const withForms = <T extends { allowedForms: unknown }>(row: T) => ({
  ...row,
  allowedForms: submissionForms(row.allowedForms),
});

/** Bài của học viên, mới giao trước. Sắp xếp theo hạn là việc của màn hình. */
export async function memberAssignments(tx: Tx, membershipId: string | null) {
  const rows = await tx.$queryRaw<MemberAssignmentRow[]>`
    SELECT * FROM member_assignments(${membershipId}::text)
    ORDER BY "assignedAt" DESC, "assignmentId"`;
  return rows.map(withForms);
}

/** Một bài của học viên (không cần biết membership: mỗi học viên một target/bài). */
export async function memberAssignment(tx: Tx, assignmentId: string) {
  const [row] = await tx.$queryRaw<MemberAssignmentRow[]>`
    SELECT * FROM member_assignments(NULL) WHERE "assignmentId" = ${assignmentId}
    ORDER BY ("membershipStatus" = 'ACTIVE') DESC, "assignedAt" DESC LIMIT 1`;
  return row ? withForms(row) : null;
}

/** Trạng thái để gọi `canSubmit`/`isOverdue`/`submissionLabel` từ một hàng đọc. */
export function memberDeadlineState(
  row: Pick<
    MemberAssignmentRow,
    | "classStatus"
    | "membershipStatus"
    | "status"
    | "dueAt"
    | "allowLate"
    | "individualDueAt"
    | "resubmitRequestId"
    | "resubmitDueAt"
    | "currentAttemptId"
    | "currentReturned"
    | "replacementCount"
  >,
  maxReplacements: number,
): DeadlineState {
  const open = row.resubmitRequestId !== null;
  return {
    // Projection chỉ trả hàng khi workspace ACTIVE và target chưa thu hồi.
    workspaceStatus: "ACTIVE",
    classStatus: row.classStatus,
    membershipStatus: row.membershipStatus,
    assignment: {
      status: row.status,
      dueAt: row.dueAt,
      allowLate: row.allowLate,
    },
    target: { individualDueAt: row.individualDueAt, revokedAt: null },
    openResubmit: open ? { dueAt: row.resubmitDueAt } : null,
    submittedInTurn: !open && row.currentAttemptId !== null,
    returnedInTurn: !open && row.currentReturned,
    replacementCount: row.replacementCount,
    maxReplacements,
  };
}

export type MemberAttachment = {
  versionId: string;
  assetId: string | null;
  name: string;
  caption: string | null;
  extension: string | null;
  formatGroup: FormatGroup | null;
  bytes: number | null;
  externalUrl: string | null;
  externalProvider: ExternalProvider | null;
  ready: boolean;
};

export type MemberAssignmentContentRow = {
  revisionId: string;
  number: number;
  isCurrent: boolean;
  title: string;
  body: string;
  links: M05Link[];
  gradeMode: GradeMode;
  maxScore: Prisma.Decimal | null;
  changeKind: AssignmentChangeKind;
  changeNote: string | null;
  publishedAt: Date;
  attachments: MemberAttachment[];
};

/** Nội dung đề: bản hiện hành trước, rồi các bản mình đã nộp theo (rỗng khi Q12 chặn). */
export function memberAssignmentDetail(
  tx: Tx,
  membershipId: string,
  assignmentId: string,
) {
  return tx.$queryRaw<MemberAssignmentContentRow[]>`
    SELECT * FROM member_assignment_detail(${membershipId}, ${assignmentId})`;
}

export type MemberSubmissionFile = {
  assetId: string;
  name: string | null;
  extension: string;
  formatGroup: FormatGroup | null;
  bytes: number | null;
  status: string;
  rejectionCode: string | null;
};

export type MemberAttemptRow = {
  submissionId: string;
  code: string;
  attemptId: string;
  number: number;
  state: AttemptStatus;
  isCurrent: boolean;
  revisionId: string;
  revisionNumber: number;
  text: string;
  links: M05Link[];
  submittedAt: Date | null;
  late: boolean;
  version: number;
  updatedAt: Date;
  files: MemberSubmissionFile[];
};

/** Các lần nộp của mình (gồm nháp), mới nhất trước. */
export function memberSubmission(
  tx: Tx,
  membershipId: string,
  assignmentId: string,
) {
  return tx.$queryRaw<MemberAttemptRow[]>`
    SELECT * FROM member_submission(${membershipId}, ${assignmentId})`;
}

export type MemberResultRow = {
  gradeId: string;
  assignmentId: string;
  targetId: string;
  membershipId: string;
  attemptId: string;
  attemptNumber: number;
  number: number;
  isOfficial: boolean;
  mode: GradeMode;
  score: Prisma.Decimal | null;
  maxScore: Prisma.Decimal | null;
  passed: boolean | null;
  feedback: string;
  changeReason: string | null;
  returnedAt: Date;
  files: Array<{
    assetId: string;
    name: string | null;
    extension: string;
    formatGroup: FormatGroup | null;
    bytes: number | null;
  }>;
  disputes: Array<{
    id: string;
    status: GradeDisputeStatus;
    body: string;
    response: string | null;
    createdAt: string;
    resolvedAt: string | null;
  }>;
};

/** Kết quả ĐÃ TRẢ (không nháp, không ghi chú riêng), mới trả trước. */
export function memberResults(
  tx: Tx,
  membershipId: string | null,
  assignmentId: string | null = null,
) {
  return tx.$queryRaw<MemberResultRow[]>`
    SELECT * FROM member_results(${membershipId}::text, ${assignmentId}::text)`;
}

export type MemberFinalEvaluationRow = {
  evaluationId: string;
  membershipId: string;
  number: number;
  score: Prisma.Decimal | null;
  maxScore: Prisma.Decimal | null;
  passed: boolean | null;
  comment: string;
  changeReason: string | null;
  returnedAt: Date;
};

/** Đánh giá tổng kết đã trả; hàng đầu của mỗi membership là bản hiện hành. */
export function memberFinalEvaluations(tx: Tx, membershipId: string | null) {
  return tx.$queryRaw<MemberFinalEvaluationRow[]>`
    SELECT * FROM member_final_evaluations(${membershipId}::text)`;
}
