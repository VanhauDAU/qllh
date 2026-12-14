/**
 * Tệp M05 trên pipeline lưu trữ M04 (F-05, thiết kế 8.5, 8.10, 13):
 * - `SUBMISSION_FILE`: học viên tải, tính quota workspace của giáo viên;
 * - `GRADE_FILE`: giáo viên tải tệp chữa vào bản chấm nháp;
 * - học viên mở tệp đề, bài nộp của mình, tệp chữa của kết quả đã trả.
 *
 * Học viên không có quyền trên `MediaAsset`/quota (M04-D08): guard và móc
 * nghiệp vụ chạy ở ngữ cảnh MEMBER, riêng phần ghi kho mượn ngữ cảnh worker của
 * đúng workspace đó, trong cùng transaction.
 */
import type { Prisma } from "@qllh/database";
import {
  quizRunDecision,
  classAllows,
  DomainError,
  m05IdSchema,
  memberUploadSchema,
} from "@qllh/domain";
import { createId, type M01Actor } from "../../m01/shared";
import { m04Error, registerPurposeGuard } from "../../m04/shared";
import { registerObjectHooks } from "../../m04/storage/hooks";
import { serveGrantedObject, type ServeMode } from "../../m04/storage/serve";
import {
  cancelUploadIn,
  completeUploadIn,
  createUploadIn,
  getUploadStatusIn,
  signUploadPartsIn,
  type UploadSession,
} from "../../m04/storage/uploads";
import { memberTransaction, studentReadTransaction } from "./context";
import { m05Error, withM05Errors } from "./errors";
import { lockMemberAssignment } from "./member-write";
import { readM05Settings } from "./settings";
import { readQuizRun } from "../submissions/quiz";

type Tx = Prisma.TransactionClient;

/** Chạy `work` như worker của workspace rồi trả lại ngữ cảnh MEMBER. */
async function asStorage<T>(tx: Tx, work: () => Promise<T>) {
  await tx.$executeRaw`SELECT set_config('app.actor_role', 'SYSTEM', true)`;
  const value = await work();
  // Lỗi thì transaction rollback toàn bộ, kể cả set_config: không cần finally.
  await tx.$executeRaw`SELECT set_config('app.actor_role', 'MEMBER', true)`;
  return value;
}

function memberUploads(actor: M01Actor, membershipId: string): UploadSession {
  return {
    actor,
    purposes: ["SUBMISSION_FILE"],
    ownOnly: true,
    run: ({ write }, work) =>
      withM05Errors(() =>
        memberTransaction(actor, membershipId, async ({ tx, workspaceId }) => {
          if (write) {
            const workspace = await tx.workspace.findFirst({
              where: { id: workspaceId },
              select: { status: true },
            });
            if (workspace?.status !== "ACTIVE")
              throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
          }
          return work({
            tx,
            workspaceId,
            storage: (inner) => asStorage(tx, inner),
          });
        }),
      ),
  };
}

/** Phiên tải của lượt đã có: tìm lại membership từ tệp, không tin client. */
async function existingUpload(
  actor: M01Actor,
  uploadId: string,
  checkClock = false,
): Promise<UploadSession> {
  m05IdSchema.parse(uploadId);
  const membershipId = await studentReadTransaction(actor, async (tx) => {
    const [row] = await tx.$queryRaw<Array<{ id: string | null }>>`
      SELECT m05_member_upload(${uploadId}) AS id`;
    return row?.id ?? null;
  });
  if (!membershipId) throw m04Error("UPLOAD_NOT_FOUND");
  const session = memberUploads(actor, membershipId);
  if (!checkClock) return session;
  return {
    ...session,
    run: (options, work) =>
      session.run(options, async (scope) => {
        const attachment = await asStorage(scope.tx, () =>
          scope.tx.submissionFile.findFirst({
            where: {
              workspaceId: scope.workspaceId,
              assetId: uploadId,
              attempt: { state: "DRAFT" },
            },
            select: {
              attempt: {
                select: {
                  submission: {
                    select: { target: { select: { assignmentId: true } } },
                  },
                },
              },
            },
          }),
        );
        if (attachment) {
          const { assignmentId } = attachment.attempt.submission.target;
          const { now, state } = await lockMemberAssignment(
            scope.tx,
            assignmentId,
          );
          const assessment = await readQuizRun(
            scope.tx,
            membershipId,
            assignmentId,
          );
          const decision = quizRunDecision(state, now, assessment);
          if (assessment && !decision.allowed)
            throw m05Error("SUBMISSION_CLOSED", { reason: decision.reason });
        }
        return work(scope);
      }),
  };
}

/** `POST /api/m05/me/uploads`: `context` = { membershipId, assignmentId }. */
export async function createMemberUpload(actor: M01Actor, rawInput: unknown) {
  const raw = (rawInput ?? {}) as Record<string, unknown>;
  const context = memberUploadSchema.parse(raw.context);
  try {
    return await createUploadIn(memberUploads(actor, context.membershipId), {
      ...raw,
      context,
    });
  } catch (error) {
    // Không cho học viên biết dung lượng workspace của giáo viên.
    if (error instanceof DomainError && error.code === "QUOTA_EXCEEDED")
      throw m04Error("QUOTA_EXCEEDED");
    throw error;
  }
}

export async function signMemberUploadParts(
  actor: M01Actor,
  uploadId: string,
  rawInput: unknown,
) {
  return signUploadPartsIn(
    await existingUpload(actor, uploadId),
    uploadId,
    rawInput,
  );
}

export async function completeMemberUpload(
  actor: M01Actor,
  uploadId: string,
  rawInput: unknown,
) {
  return completeUploadIn(
    await existingUpload(actor, uploadId, true),
    uploadId,
    rawInput,
  );
}

/** Hủy lượt đang tải: trả dung lượng và gỡ tệp khỏi nháp. */
export async function cancelMemberUpload(actor: M01Actor, uploadId: string) {
  return cancelUploadIn(await existingUpload(actor, uploadId), uploadId);
}

export async function getMemberUploadStatus(actor: M01Actor, uploadId: string) {
  return getUploadStatusIn(await existingUpload(actor, uploadId), uploadId);
}

/**
 * Học viên mở tệp QUA BÀI TẬP. Quyền kiểm ở `m05_member_can_read_file`; tệp chỉ
 * có chia sẻ lớp phải đi đường chia sẻ của M04 (có thể bị cấm tải xuống).
 */
export async function serveMemberAssignmentFile(
  actor: M01Actor,
  input: { membershipId: string; assetId: string },
  options: { mode: ServeMode; range: string | null },
) {
  const workspaceId = await studentReadTransaction(actor, async (tx) => {
    const [row] = await tx.$queryRaw<Array<{ id: string | null }>>`
      SELECT m05_member_can_read_file(${input.assetId}, ${input.membershipId}) AS id`;
    return row?.id ?? null;
  });
  if (!workspaceId) throw m04Error("FILE_NOT_FOUND", undefined, 404);
  return serveGrantedObject(
    { workspaceId, assetId: input.assetId, requestId: actor.requestId },
    { ...options, canDownload: true },
  );
}

// ---------------------------------------------------------------------------
// SUBMISSION_FILE — tệp đang tải nằm sẵn trong nháp để khay tải lên và danh sách
// tệp là một; nộp bài chỉ qua khi mọi tệp READY.
// ---------------------------------------------------------------------------

/** Tệp còn tính vào giới hạn của một lần nộp (bị từ chối thì không tính). */
async function attachedSize(tx: Tx, assetIds: string[]) {
  if (!assetIds.length) return { count: 0, bytes: 0 };
  const rows = await tx.mediaAsset.findMany({
    where: {
      id: { in: assetIds },
      status: { notIn: ["REJECTED", "DELETED"] },
    },
    select: { bytes: true, expectedBytes: true },
  });
  return {
    count: rows.length,
    bytes: rows.reduce(
      (sum, row) => sum + Number(row.bytes ?? row.expectedBytes ?? 0n),
      0,
    ),
  };
}

registerPurposeGuard("SUBMISSION_FILE", async (tx, _actor, ctx) => {
  const { row, state, now } = await lockMemberAssignment(
    tx,
    ctx.context.assignmentId ?? "",
  );
  const decision = quizRunDecision(
    state,
    now,
    await readQuizRun(tx, row.membershipId, row.assignmentId),
  );
  if (!decision.allowed)
    throw decision.reason === "MEMBER_NOT_ACTIVE"
      ? m05Error("MEMBER_NOT_ACTIVE")
      : m05Error("SUBMISSION_CLOSED", { reason: decision.reason });
  if (!row.allowedForms.includes("FILE"))
    throw m05Error("SUBMISSION_FORM_NOT_ALLOWED", { form: "FILE" });
  if (!row.draftAttemptId) throw m05Error("SUBMISSION_NOT_FOUND");
  const limits = await readM05Settings(tx, [
    "submission.max_files",
    "submission.max_file_bytes",
    "submission.max_total_bytes",
  ]);
  if (ctx.bytes > limits["submission.max_file_bytes"])
    throw m04Error("FILE_TOO_LARGE", {
      maxBytes: limits["submission.max_file_bytes"],
      group: ctx.group,
    });
  const attemptId = row.draftAttemptId;
  const current = await asStorage(tx, async () => {
    const files = await tx.submissionFile.findMany({
      where: { workspaceId: ctx.workspaceId, attemptId },
      select: { assetId: true },
    });
    return attachedSize(
      tx,
      files.map((file) => file.assetId),
    );
  });
  if (current.count + 1 > limits["submission.max_files"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "FILES",
      limit: limits["submission.max_files"],
    });
  if (current.bytes + ctx.bytes > limits["submission.max_total_bytes"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "TOTAL_BYTES",
      limit: limits["submission.max_total_bytes"],
    });
});

registerObjectHooks("SUBMISSION_FILE", {
  async onReserved(tx, ctx) {
    const { row } = await lockMemberAssignment(
      tx,
      ctx.context.assignmentId ?? "",
    );
    const [attached] = await tx.$queryRaw<Array<{ ok: boolean }>>`
      SELECT m05_member_attach_file(${createId()}, ${row.draftAttemptId}, ${ctx.assetId}) AS ok`;
    if (!attached?.ok) throw m05Error("SUBMISSION_NOT_FOUND");
  },
  async onCancelled(tx, ctx) {
    await tx.submissionFile.deleteMany({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
    });
  },
});

// ---------------------------------------------------------------------------
// GRADE_FILE
// ---------------------------------------------------------------------------

registerPurposeGuard("GRADE_FILE", async (tx, _actor, ctx) => {
  const id = ctx.context.gradeRevisionId ?? "";
  // Khóa bản chấm: hai tệp tải cùng lúc không vượt giới hạn, không lọt sau khi trả.
  await tx.$queryRaw`SELECT 1 FROM "GradeRevision"
    WHERE "workspaceId" = ${ctx.workspaceId} AND id = ${id} FOR UPDATE`;
  const grade = await tx.gradeRevision.findFirst({
    where: {
      id,
      workspaceId: ctx.workspaceId,
      attempt: { submission: { target: { assignment: { trashedAt: null } } } },
    },
    select: {
      state: true,
      attachments: { select: { assetId: true } },
      attempt: {
        select: {
          submission: {
            select: {
              target: {
                select: {
                  assignment: {
                    select: { classroom: { select: { status: true } } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!grade) throw m05Error("GRADE_NOT_FOUND");
  if (grade.state !== "DRAFT") throw m05Error("GRADE_ALREADY_RETURNED");
  if (
    !classAllows(
      "grading",
      grade.attempt.submission.target.assignment.classroom.status,
    )
  )
    throw new DomainError("CLASS_STATE_INVALID", undefined, 409);
  const limits = await readM05Settings(tx, [
    "grading.attachment_max_files",
    "grading.attachment_max_bytes",
  ]);
  if (ctx.bytes > limits["grading.attachment_max_bytes"])
    throw m04Error("FILE_TOO_LARGE", {
      maxBytes: limits["grading.attachment_max_bytes"],
      group: ctx.group,
    });
  const current = await attachedSize(
    tx,
    grade.attachments.map((file) => file.assetId),
  );
  if (current.count + 1 > limits["grading.attachment_max_files"])
    throw m05Error("SUBMISSION_LIMIT", {
      kind: "FILES",
      limit: limits["grading.attachment_max_files"],
    });
});

registerObjectHooks("GRADE_FILE", {
  async onReserved(tx, ctx) {
    const gradeRevisionId = ctx.context.gradeRevisionId ?? "";
    const last = await tx.gradeAttachment.aggregate({
      where: { workspaceId: ctx.workspaceId, gradeRevisionId },
      _max: { position: true },
    });
    await tx.gradeAttachment.create({
      data: {
        workspaceId: ctx.workspaceId,
        gradeRevisionId,
        assetId: ctx.assetId,
        position: (last._max.position ?? -1) + 1,
      },
    });
  },
  async onCancelled(tx, ctx) {
    await tx.gradeAttachment.deleteMany({
      where: { workspaceId: ctx.workspaceId, assetId: ctx.assetId },
    });
  },
});
