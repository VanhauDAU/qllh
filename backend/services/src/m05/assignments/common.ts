/**
 * Phần dùng chung của M05-02 (soạn, giao, quản lý bài tập; thiết kế mục 8.1–8.9).
 * Mọi hàm nhận `scope` của một transaction đã kiểm quyền (giáo viên hoặc worker
 * của đúng workspace).
 */
import { Prisma } from "@qllh/database";
import {
  classAllows,
  DomainError,
  m05LinkSchema,
  toSearchText,
  quizMedia,
  quizProblems,
  quizSchema,
  quizTextLength,
  quizTotal,
  type Quiz,
  type AssignmentContentFacts,
  type AssignmentContentInput,
  type AssignmentFileState,
  type M05Link,
} from "@qllh/domain";
import {
  versionSelect,
  versionSummary,
  type VersionSummary,
} from "../../m04/library/common";
import { lockWorkspaceShared } from "../shared/context";
import { m05Error } from "../shared/errors";
import { readM05Settings } from "../shared/settings";

export type Tx = Prisma.TransactionClient;
export type Scope = { tx: Tx; workspaceId: string };
/** Người thực hiện; worker công bố theo hẹn dùng `actorId = null`. */
export type Doer = { actorId: string | null; requestId: string };

export async function loadClass({ tx, workspaceId }: Scope, classId: string) {
  const row = await tx.classroom.findFirst({
    where: { id: classId, workspaceId },
    select: { id: true, code: true, name: true, status: true, timezone: true },
  });
  if (!row) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

/** Soạn/giao/đóng/mở bài chỉ khi lớp đang dạy (M05-D15). */
export function assertClassOpen(status: string) {
  if (!classAllows("assignments", status))
    throw new DomainError("CLASS_STATE_INVALID", undefined, 409, {
      classStatus: status,
    });
}

/** Khóa SHARE: lớp không kết thúc giữa chừng (coordinator M02 khóa UPDATE). */
export async function lockClassShared(
  { tx, workspaceId }: Scope,
  classId: string,
) {
  await lockWorkspaceShared({ tx, workspaceId });
  await tx.$queryRaw`SELECT 1 FROM "Classroom"
    WHERE "workspaceId" = ${workspaceId} AND id = ${classId} FOR SHARE`;
  return loadClass({ tx, workspaceId }, classId);
}

export function assertExpected(current: number, expected: number) {
  if (current !== expected)
    throw m05Error("ASSIGNMENT_DRAFT_STALE", { currentVersion: current });
}

/**
 * Định danh bản nháp đang soạn. Bản sửa đề mang cả bản hiện hành làm gốc: bản
 * hiện hành vừa đổi thì phần soạn trên bản cũ không được lưu đè.
 */
export const draftTokenOf = (row: {
  status: string;
  currentRevisionId: string | null;
  draftRevisionId: string | null;
}) =>
  row.status === "DRAFT"
    ? `draft:${row.draftRevisionId}`
    : `${row.currentRevisionId}:${row.draftRevisionId ?? "-"}`;

/** Gọi sau khi khóa bài. Bài nháp chỉ có một bản nháp nên được phép không gửi. */
export function assertDraftToken(
  row: Parameters<typeof draftTokenOf>[0],
  token: string | undefined,
) {
  if (token === undefined && row.status === "DRAFT") return;
  if (token !== draftTokenOf(row))
    throw m05Error("ASSIGNMENT_DRAFT_STALE", { reason: "DRAFT_REPLACED" });
}

// ---------------------------------------------------------------------------
// Giới hạn
// ---------------------------------------------------------------------------

export async function assignmentLimits(tx: Tx) {
  const values = await readM05Settings(tx, [
    "assignment.max_files",
    "assignment.max_file_bytes",
    "assignment.max_total_bytes",
    "assignment.max_links",
    "assignment.max_body_chars",
    "grading.max_score_limit",
  ]);
  return {
    maxFiles: values["assignment.max_files"],
    maxFileBytes: values["assignment.max_file_bytes"],
    maxTotalBytes: values["assignment.max_total_bytes"],
    maxLinks: values["assignment.max_links"],
    maxBodyChars: values["assignment.max_body_chars"],
    maxScore: values["grading.max_score_limit"],
  };
}
export type AssignmentLimits = Awaited<ReturnType<typeof assignmentLimits>>;

// ---------------------------------------------------------------------------
// Tệp đề bài = phiên bản tài liệu kho (M05-D08)
// ---------------------------------------------------------------------------

const fileSelect = {
  ...versionSelect,
  document: {
    select: {
      id: true,
      code: true,
      name: true,
      trashedAt: true,
      purgedAt: true,
      currentVersionId: true,
    },
  },
} satisfies Prisma.DocumentVersionSelect;

export type AssignmentFile = {
  versionId: string;
  documentId: string;
  documentCode: string;
  name: string;
  caption: string;
  fileState: AssignmentFileState;
  bytes: number | null;
  /** Kho đã có phiên bản mới hơn bản đang gắn. */
  outdated: boolean;
  version: VersionSummary;
};

function toFile(
  row: Prisma.DocumentVersionGetPayload<{ select: typeof fileSelect }>,
  caption: string,
): AssignmentFile {
  const version = versionSummary(row);
  return {
    versionId: row.id,
    documentId: row.document.id,
    documentCode: row.document.code,
    name: row.document.name,
    caption,
    fileState:
      row.document.trashedAt || row.document.purgedAt
        ? "TRASHED"
        : version.state,
    // Liên kết ngoài không chiếm dung lượng.
    bytes: version.group === "LINK" ? null : version.bytes,
    outdated:
      row.document.currentVersionId !== null &&
      row.document.currentVersionId !== row.id,
    version,
  };
}

/** Tệp của một bản đề theo thứ tự hiển thị. */
export async function revisionFiles(
  { tx, workspaceId }: Scope,
  revisionId: string,
) {
  const rows = await tx.assignmentAttachment.findMany({
    where: { workspaceId, revisionId },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { caption: true, docVersion: { select: fileSelect } },
  });
  return rows.map((row) => toFile(row.docVersion, row.caption ?? ""));
}

/** Phiên bản giáo viên vừa chọn; không thuộc workspace → báo tệp không dùng được. */
export async function filesByVersion(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
) {
  if (!versionIds.length) return new Map<string, AssignmentFile>();
  const rows = await tx.documentVersion.findMany({
    where: { workspaceId, id: { in: [...versionIds] } },
    select: fileSelect,
  });
  return new Map(rows.map((row) => [row.id, toFile(row, "")]));
}

// ---------------------------------------------------------------------------
// Bản đề
// ---------------------------------------------------------------------------

export function readLinks(value: unknown): M05Link[] {
  const parsed = m05LinkSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

type RevisionRow = {
  title: string;
  body: string;
  links: Prisma.JsonValue;
  gradeMode: AssignmentContentFacts["grade"]["mode"];
  maxScore: Prisma.Decimal | null;
  quiz?: Prisma.JsonValue;
};

export function contentFacts(
  revision: RevisionRow,
  files: AssignmentFile[],
  limits?: AssignmentLimits,
): AssignmentContentFacts {
  const quiz = readQuiz(revision.quiz);
  return {
    quiz: quiz !== null,
    quizInvalid:
      quiz !== null &&
      (quizProblems(quiz, limits?.maxScore ?? 1000).length > 0 ||
        revision.gradeMode !== "NUMERIC" ||
        Number(revision.maxScore) !== quizTotal(quiz) / 100 ||
        revision.body.length + quizTextLength(quiz) >
          (limits?.maxBodyChars ?? 30_000) ||
        quizMedia(quiz).some(
          (media) => !files.some((file) => quizMediaMatches(file, media)),
        )),
    title: revision.title,
    body: revision.body,
    links: readLinks(revision.links),
    files: files.map((file) => ({ state: file.fileState, bytes: file.bytes })),
    grade: {
      mode: revision.gradeMode,
      maxScore: revision.maxScore === null ? null : Number(revision.maxScore),
    },
  };
}

export function readQuiz(value: unknown): Quiz | null {
  return value == null ? null : quizSchema.parse(value);
}

export function quizJson(value: Quiz | null) {
  return value === null ? Prisma.JsonNull : value;
}

export function quizMediaMatches(
  file: AssignmentFile,
  media: ReturnType<typeof quizMedia>[number],
) {
  return (
    file.versionId === media.versionId &&
    file.version.group === media.kind &&
    file.bytes !== null &&
    file.bytes <= (media.kind === "IMAGE" ? 20_000_000 : 50_000_000)
  );
}

/** Ghi nội dung và tệp của một bản đề còn nháp. */
export async function writeRevision(
  { tx, workspaceId }: Scope,
  revisionId: string,
  input: Pick<
    AssignmentContentInput,
    | "title"
    | "body"
    | "links"
    | "gradeMode"
    | "maxScore"
    | "attachments"
    | "quiz"
  >,
) {
  await tx.assignmentRevision.update({
    where: { id: revisionId },
    data: {
      title: input.title,
      body: input.body,
      links: input.links as Prisma.InputJsonValue,
      gradeMode: input.gradeMode,
      maxScore: input.maxScore,
      ...(input.quiz !== undefined ? { quiz: quizJson(input.quiz) } : {}),
      version: { increment: 1 },
    },
  });
  const existing = await tx.assignmentAttachment.findMany({
    where: { workspaceId, revisionId },
    select: { id: true, versionId: true, caption: true, position: true },
  });
  const wanted = new Set(input.attachments.map((row) => row.versionId));
  const removed = existing.filter((row) => !wanted.has(row.versionId));
  if (removed.length)
    await tx.assignmentAttachment.deleteMany({
      where: { workspaceId, id: { in: removed.map((row) => row.id) } },
    });
  const byVersion = new Map(existing.map((row) => [row.versionId, row]));
  for (const [position, row] of input.attachments.entries()) {
    const caption = row.caption || null;
    const current = byVersion.get(row.versionId);
    if (!current)
      await tx.assignmentAttachment.create({
        data: {
          workspaceId,
          revisionId,
          versionId: row.versionId,
          caption,
          position,
        },
      });
    else if (current.position !== position || current.caption !== caption)
      await tx.assignmentAttachment.update({
        where: { id: current.id },
        data: { caption, position },
      });
  }
}

/** Bài đã có bản chấm (nháp hoặc đã trả): khóa chế độ và thang (M05-D10). */
export async function hasGrades(
  { tx, workspaceId }: Scope,
  assignmentId: string,
) {
  const grade = await tx.gradeRevision.findFirst({
    where: { workspaceId, attempt: { revision: { assignmentId } } },
    select: { id: true },
  });
  return grade !== null;
}

// ---------------------------------------------------------------------------
// Học viên
// ---------------------------------------------------------------------------

export const memberSelect = {
  id: true,
  alias: true,
  status: true,
  student: {
    select: {
      id: true,
      code: true,
      user: { select: { name: true } },
    },
  },
} satisfies Prisma.MembershipSelect;

export function memberDto(
  row: Prisma.MembershipGetPayload<{ select: typeof memberSelect }>,
) {
  return {
    membershipId: row.id,
    studentId: row.student.id,
    studentCode: row.student.code,
    name: row.alias ?? row.student.user?.name ?? row.student.code,
    status: row.status,
  };
}

export const assignmentSearchText = (code: string, title: string) =>
  toSearchText(code, title).slice(0, 400);
