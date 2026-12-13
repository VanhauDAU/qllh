/**
 * Học viên GHI (thiết kế 8.5): chỉ qua hàm SQL SECURITY DEFINER, trong
 * `memberTransaction`. Nền giữ quyền, khóa và bất biến; service nghiệp vụ lo
 * thứ tự kiểm tra, audit, outbox, mã lỗi. Bọc lệnh bằng `withM05Errors`.
 *
 * Thứ tự chuẩn của mọi lệnh ghi: `lockMemberAssignment` → `canSubmit(state,
 * now)` → hàm ghi. Khóa trước để hạn, trạng thái và giờ luôn là bản mới nhất.
 */
import { submissionForms } from "./member-access";
import type { Prisma } from "@qllh/database";
import type {
  AssignmentStatus,
  ClassStatus,
  DeadlineState,
  M05Link,
  MembershipStatus,
  SubmissionForm,
} from "@qllh/domain";
import { createId } from "../../m01/shared";
import { m03Error } from "../../m03/shared/errors";
import { nextSubmissionCode } from "./codes";
import { m05Error } from "./errors";
import { readM05Settings } from "./settings";

type Tx = Prisma.TransactionClient;

export type LockedMemberAssignment = {
  dbNow: Date;
  workspaceId: string;
  workspaceStatus: string;
  classId: string;
  classStatus: ClassStatus;
  membershipId: string;
  membershipStatus: MembershipStatus;
  assignmentId: string;
  assignmentStatus: AssignmentStatus;
  allowedForms: SubmissionForm[];
  dueAt: Date | null;
  allowLate: boolean;
  currentRevisionId: string;
  targetId: string;
  individualDueAt: Date | null;
  revokedAt: Date | null;
  resubmitRequestId: string | null;
  resubmitDueAt: Date | null;
  submissionId: string | null;
  replacementCount: number;
  draftAttemptId: string | null;
  draftVersion: number | null;
  currentAttemptId: string | null;
  currentReturned: boolean;
};

/**
 * Khóa bài của học viên và trả trạng thái mới nhất kèm giờ database lấy SAU khi
 * có khóa. Không được giao bài (hoặc bài còn nháp) → 404, không phải 403.
 */
export async function lockMemberAssignment(tx: Tx, assignmentId: string) {
  const [locked] = await tx.$queryRaw<LockedMemberAssignment[]>`
    SELECT * FROM m05_member_lock(${assignmentId})`;
  if (!locked) throw m05Error("ASSIGNMENT_NOT_FOUND");
  const row = { ...locked, allowedForms: submissionForms(locked.allowedForms) };
  const settings = await readM05Settings(tx, ["submission.max_replacements"]);
  const open = row.resubmitRequestId !== null;
  const state: DeadlineState = {
    workspaceStatus: row.workspaceStatus,
    classStatus: row.classStatus,
    membershipStatus: row.membershipStatus,
    assignment: {
      status: row.assignmentStatus,
      dueAt: row.dueAt,
      allowLate: row.allowLate,
    },
    target: { individualDueAt: row.individualDueAt, revokedAt: row.revokedAt },
    openResubmit: open ? { dueAt: row.resubmitDueAt } : null,
    submittedInTurn: !open && row.currentAttemptId !== null,
    returnedInTurn: !open && row.currentReturned,
    replacementCount: row.replacementCount,
    maxReplacements: settings["submission.max_replacements"],
  };
  return { row, state, now: row.dbNow };
}

/**
 * Mở nháp (tạo bài nộp BN… lần đầu). Đã có nháp thì trả lại nháp đó.
 * `copyCurrent`: chép chữ, liên kết và tham chiếu tệp của bài đang hiệu lực.
 */
export async function openMemberDraft(
  tx: Tx,
  locked: LockedMemberAssignment,
  options: { copyCurrent: boolean },
) {
  // Chỉ cấp mã khi thật sự tạo bài nộp, để dãy BN không thủng vô cớ.
  const code = locked.submissionId
    ? ""
    : await nextSubmissionCode(tx, locked.workspaceId);
  const [row] = await tx.$queryRaw<
    Array<{
      submissionId: string;
      attemptId: string;
      version: number;
      created: boolean;
    }>
  >`SELECT * FROM m05_member_open_draft(
      ${locked.assignmentId}, ${createId()}, ${createId()}, ${code}, ${options.copyCurrent})`;
  return row!;
}

/** Tự lưu nháp. Trả phiên bản mới; lệch phiên bản → `SUBMISSION_DRAFT_STALE`. */
export async function saveMemberDraft(
  tx: Tx,
  input: {
    attemptId: string;
    expectedVersion: number;
    text: string;
    links: readonly M05Link[];
  },
) {
  const [row] = await tx.$queryRaw<Array<{ version: number | null }>>`
    SELECT m05_member_save_draft(${input.attemptId}, ${input.expectedVersion}::int,
      ${input.text}, ${JSON.stringify(input.links)}::jsonb) AS version`;
  const version = row?.version ?? null;
  if (version === null) throw m05Error("SUBMISSION_NOT_FOUND");
  if (version < 0) throw m05Error("SUBMISSION_DRAFT_STALE");
  return version;
}

/** Gỡ tệp khỏi nháp (không đụng lần đã nộp dùng chung tệp). */
export async function detachMemberFile(
  tx: Tx,
  input: { attemptId: string; assetId: string },
) {
  const [row] = await tx.$queryRaw<Array<{ ok: boolean }>>`
    SELECT m05_member_detach_file(${input.attemptId}, ${input.assetId}) AS ok`;
  if (!row?.ok) throw m05Error("SUBMISSION_NOT_FOUND");
}

/**
 * Nộp nháp. Gọi SAU `lockMemberAssignment` + `canSubmit` trong cùng
 * transaction; `late` lấy từ quyết định đó. Bài cũ chỉ mất hiệu lực khi bài mới
 * hợp lệ hoàn toàn (R-09).
 */
export async function submitMemberDraft(
  tx: Tx,
  input: { attemptId: string; expectedVersion: number; late: boolean },
) {
  const [row] = await tx.$queryRaw<
    Array<{
      submittedAt: Date;
      replacedAttemptId: string | null;
      resubmitRequestId: string | null;
    }>
  >`SELECT * FROM m05_member_submit(
      ${input.attemptId}, ${input.expectedVersion}::int, ${input.late})`;
  return row!;
}

/** Đề nghị xem lại kết quả đã trả (Q10). Trả ID đề nghị. */
export async function openMemberDispute(
  tx: Tx,
  input: { gradeRevisionId: string; body: string },
) {
  const windowDays = (
    await readM05Settings(tx, ["grading.dispute_window_days"])
  )["grading.dispute_window_days"];
  const id = createId();
  const [row] = await tx.$queryRaw<Array<{ result: string }>>`
    SELECT m05_member_open_dispute(${id}, ${input.gradeRevisionId}, ${input.body},
      ${windowDays}::int) AS result`;
  if (row?.result === "OK") return id;
  if (row?.result === "WINDOW_CLOSED")
    throw m03Error("DISPUTE_WINDOW_CLOSED", { windowDays });
  if (row?.result === "EXISTS") throw m05Error("DISPUTE_EXISTS");
  throw m05Error("GRADE_NOT_FOUND");
}

export async function withdrawMemberDispute(tx: Tx, disputeId: string) {
  const [row] = await tx.$queryRaw<Array<{ result: string }>>`
    SELECT m05_member_withdraw_dispute(${disputeId}) AS result`;
  if (row?.result !== "OK")
    throw m05Error(
      "DISPUTE_NOT_FOUND",
      undefined,
      row?.result === "NOT_PENDING" ? 409 : 404,
    );
}
