/**
 * Quy tắc soạn và công bố bài tập (thiết kế M05 mục 8.1, 8.2) — hàm thuần, dùng
 * chung service và trình soạn đề: giao diện báo trước đúng những gì server sẽ
 * chặn. Service truyền `dbNow(tx)`; giờ ở trình duyệt chỉ để gợi ý.
 */
import { classAllows } from "./class-access-rules";
import { validGradeConfig, type GradeConfig } from "./m05-grade";

type When = Date | string;
const ms = (value: When) => new Date(value).getTime();

/** Tình trạng một tệp đề bài (phiên bản tài liệu trong kho). */
export const assignmentFileStates = [
  "READY",
  "PROCESSING",
  "ERROR",
  "TRASHED",
] as const;
export type AssignmentFileState = (typeof assignmentFileStates)[number];

export const assignmentIssues = [
  "CLASS_NOT_ACTIVE",
  "LINKED_LESSON_CANCELLED",
  "LINKED_LESSON_MISSING",
  "TITLE_REQUIRED",
  "QUIZ_INVALID",
  "CONTENT_REQUIRED",
  "FORM_REQUIRED",
  "GRADE_SCALE_INVALID",
  "NO_STUDENTS",
  "DUE_IN_PAST",
  "DUE_BEFORE_SCHEDULE",
  "SCHEDULE_IN_PAST",
  "FILE_PROCESSING",
  "FILE_ERROR",
  "FILE_LIMIT",
] as const;
export type AssignmentIssue = (typeof assignmentIssues)[number];

export type AssignmentFileLimits = {
  maxFiles: number;
  maxFileBytes: number;
  maxTotalBytes: number;
};
export type AssignmentFileProblem = {
  kind: "FILES" | "FILE_BYTES" | "TOTAL_BYTES";
  limit: number;
};

/** Giới hạn tệp đề bài (S13-C); liên kết ngoài trong kho có `bytes` rỗng. */
export function assignmentFileProblem(
  files: ReadonlyArray<{ bytes: number | null }>,
  limits: AssignmentFileLimits,
): AssignmentFileProblem | null {
  if (files.length > limits.maxFiles)
    return { kind: "FILES", limit: limits.maxFiles };
  if (files.some((file) => (file.bytes ?? 0) > limits.maxFileBytes))
    return { kind: "FILE_BYTES", limit: limits.maxFileBytes };
  if (
    files.reduce((sum, file) => sum + (file.bytes ?? 0), 0) >
    limits.maxTotalBytes
  )
    return { kind: "TOTAL_BYTES", limit: limits.maxTotalBytes };
  return null;
}

export type AssignmentContentFacts = {
  title: string;
  body: string;
  quiz?: boolean;
  quizInvalid?: boolean;
  links: readonly unknown[];
  files: ReadonlyArray<{ state: AssignmentFileState; bytes: number | null }>;
  grade: GradeConfig;
};

/** Những gì còn thiếu của riêng phần đề (dùng cả khi lưu bản sửa đề). */
export function contentIssues(
  content: AssignmentContentFacts,
  limits: AssignmentFileLimits & { maxScore: number },
): AssignmentIssue[] {
  const issues: AssignmentIssue[] = [];
  if (!content.title.trim()) issues.push("TITLE_REQUIRED");
  if (content.quizInvalid) issues.push("QUIZ_INVALID");
  if (
    !content.quiz &&
    !content.body.trim() &&
    !content.files.length &&
    !content.links.length
  )
    issues.push("CONTENT_REQUIRED");
  if (!validGradeConfig(content.grade, limits.maxScore))
    issues.push("GRADE_SCALE_INVALID");
  if (
    content.files.some(
      (file) => file.state === "ERROR" || file.state === "TRASHED",
    )
  )
    issues.push("FILE_ERROR");
  if (content.files.some((file) => file.state === "PROCESSING"))
    issues.push("FILE_PROCESSING");
  if (assignmentFileProblem(content.files, limits)) issues.push("FILE_LIMIT");
  return issues;
}

/** Mọi lý do chưa công bố/hẹn giờ được, theo thứ tự nên sửa. */
export function publishIssues(
  input: AssignmentContentFacts & {
    classStatus: string;
    scope: "CLASS" | "INDIVIDUAL";
    /** Học viên đã chọn còn đang học (bài riêng). */
    activeStudents: number;
    allowedForms: readonly string[];
    dueAt: When | null;
    /** Giờ hẹn công bố; null = công bố ngay. */
    publishAt?: When | null;
  },
  limits: AssignmentFileLimits & { maxScore: number },
  now: Date,
): AssignmentIssue[] {
  const issues: AssignmentIssue[] = [];
  if (!classAllows("assignments", input.classStatus))
    issues.push("CLASS_NOT_ACTIVE");
  issues.push(...contentIssues(input, limits));
  if (!input.quiz && !input.allowedForms.length) issues.push("FORM_REQUIRED");
  if (input.scope === "INDIVIDUAL" && input.activeStudents < 1)
    issues.push("NO_STUDENTS");
  const publishAt = input.publishAt ?? null;
  if (publishAt !== null && ms(publishAt) <= now.getTime())
    issues.push("SCHEDULE_IN_PAST");
  if (input.dueAt !== null) {
    if (ms(input.dueAt) <= now.getTime()) issues.push("DUE_IN_PAST");
    else if (publishAt !== null && ms(input.dueAt) <= ms(publishAt))
      issues.push("DUE_BEFORE_SCHEDULE");
  }
  return issues;
}

/**
 * Giai đoạn hiển thị của bài: "Đã hẹn" là bài nháp có giờ công bố, không phải
 * trạng thái riêng trong database.
 */
export const assignmentStages = [
  "DRAFT",
  "SCHEDULED",
  "OPEN",
  "CLOSED",
  "WITHDRAWN",
] as const;
export type AssignmentStage = (typeof assignmentStages)[number];

export function assignmentStage(row: {
  status: string;
  scheduledPublishAt: When | null;
}): AssignmentStage {
  if (row.status === "DRAFT")
    return row.scheduledPublishAt ? "SCHEDULED" : "DRAFT";
  if (row.status === "PUBLISHED") return "OPEN";
  return row.status === "CLOSED" ? "CLOSED" : "WITHDRAWN";
}
