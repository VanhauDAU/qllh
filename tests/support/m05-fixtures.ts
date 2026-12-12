import { randomUUID } from "node:crypto";
import type { createDatabaseClient } from "@qllh/database";
import type {
  AssignmentScope,
  AssignmentStatus,
  GradeMode,
  SubmissionForm,
} from "@qllh/domain";

type Owner = ReturnType<typeof createDatabaseClient>;

/*
 * Dữ liệu tạm M05 cho test (không phải seed). Ghi bằng client owner (bỏ qua RLS,
 * vẫn chịu CHECK/trigger) để dựng trạng thái nhanh; lệnh nghiệp vụ trong test
 * vẫn phải đi qua service và ngữ cảnh RLS thật. Phần nền sở hữu file này
 * (m05-phan-cong.md mục 3): cần builder mới → ghi yêu cầu trong nhật ký.
 */

/** Xóa dữ liệu M05 của workspace tạm. Gọi từ cleanupM02, trước cleanupM04. */
export async function cleanupM05(owner: Owner, workspaceIds: string[]) {
  if (workspaceIds.length === 0) return;
  await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    for (const table of [
      "GradeDispute",
      "GradePrivateNote",
      "GradeAttachment",
      "GradeRevision",
      "FinalEvaluation",
      "ResubmitRequest",
      "SubmissionFile",
      "SubmissionAttempt",
      "Submission",
      "AssignmentDueChange",
      "AssignmentTarget",
      "AssignmentReleaseAttachment",
      "AssignmentRelease",
      "AssignmentAttachment",
      "AssignmentRevision",
      "Assignment",
    ])
      await tx.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE "workspaceId" = ANY($1)`,
        workspaceIds,
      );
    await tx.$executeRaw`DELETE FROM "MediaAsset" WHERE "workspaceId" = ANY(${workspaceIds})
      AND "purpose" IN ('SUBMISSION_FILE', 'GRADE_FILE')`;
  });
}

let seq = 0;
// Dải mã riêng cho fixture để không đụng mã service cấp (BT001…, BN001…).
const code = (prefix: "BT" | "BN") =>
  `${prefix}9${String(++seq).padStart(4, "0")}`;

export type AssignmentFixture = {
  workspaceId: string;
  teacherId: string;
  classId: string;
  lessonId?: string;
  title?: string;
  body?: string;
  scope?: AssignmentScope;
  /** Mặc định `PUBLISHED`. */
  status?: AssignmentStatus;
  forms?: SubmissionForm[];
  gradeMode?: GradeMode;
  maxScore?: number;
  dueAt?: Date | null;
  allowLate?: boolean;
  publishedAt?: Date;
  /** Membership được giao (bỏ trống khi nháp). */
  membershipIds?: string[];
  /** Phiên bản tài liệu đính kèm đề. */
  versionIds?: string[];
};

/** Bài tập với bản đề số 1 và đối tượng giao. */
export async function m05Assignment(owner: Owner, input: AssignmentFixture) {
  const status = input.status ?? "PUBLISHED";
  const gradeMode = input.gradeMode ?? "NUMERIC";
  const published = status !== "DRAFT";
  // Mặc định công bố 2 ngày trước để dựng được bài đã quá hạn.
  const at = input.publishedAt ?? new Date(Date.now() - 48 * 3_600_000);
  const assignmentCode = code("BT");
  const assignment = await owner.$transaction(async (tx) => {
    const row = await tx.assignment.create({
      data: {
        workspaceId: input.workspaceId,
        classId: input.classId,
        lessonId: input.lessonId ?? null,
        code: assignmentCode,
        scope: input.scope ?? "CLASS",
        allowedForms: input.forms ?? ["TEXT", "FILE", "LINK"],
        dueAt: input.dueAt ?? null,
        allowLate: input.allowLate ?? false,
        createdById: input.teacherId,
      },
    });
    const revision = await tx.assignmentRevision.create({
      data: {
        workspaceId: input.workspaceId,
        assignmentId: row.id,
        number: 1,
        title: input.title ?? `Bài tập ${assignmentCode}`,
        body: input.body ?? "Viết một đoạn văn.",
        gradeMode,
        maxScore: gradeMode === "NUMERIC" ? (input.maxScore ?? 10) : null,
        createdById: input.teacherId,
      },
    });
    for (const [position, versionId] of (input.versionIds ?? []).entries())
      await tx.assignmentAttachment.create({
        data: {
          workspaceId: input.workspaceId,
          revisionId: revision.id,
          versionId,
          position,
        },
      });
    if (!published)
      return tx.assignment.update({
        where: { id: row.id },
        data: { draftRevisionId: revision.id },
      });
    await tx.assignmentRevision.update({
      where: { id: revision.id },
      data: { publishedAt: at, publishedById: input.teacherId },
    });
    return tx.assignment.update({
      where: { id: row.id },
      data: {
        status: "PUBLISHED",
        currentRevisionId: revision.id,
        publishedAt: at,
      },
    });
  });
  const targets = [];
  for (const membershipId of input.membershipIds ?? [])
    targets.push(
      await owner.assignmentTarget.create({
        data: {
          workspaceId: input.workspaceId,
          assignmentId: assignment.id,
          membershipId,
          source: input.scope === "INDIVIDUAL" ? "INDIVIDUAL" : "PUBLISH",
          assignedAt: at,
        },
      }),
    );
  if (status === "CLOSED" || status === "WITHDRAWN")
    await setAssignmentStatus(owner, assignment.id, status);
  return {
    assignment: await owner.assignment.findUniqueOrThrow({
      where: { id: assignment.id },
    }),
    revisionId: assignment.currentRevisionId ?? assignment.draftRevisionId!,
    targets,
  };
}

/** Đóng hoặc thu hồi một bài đang mở. */
export async function setAssignmentStatus(
  owner: Owner,
  assignmentId: string,
  status: "CLOSED" | "WITHDRAWN",
) {
  return owner.assignment.update({
    where: { id: assignmentId },
    data:
      status === "CLOSED"
        ? { status, closedAt: new Date(), closeReason: "MANUAL" }
        : {
            status,
            withdrawnAt: new Date(),
            withdrawReason: "Thử nghiệm",
          },
  });
}

/** Bản đề mới đã công bố (thay bản hiện hành). */
export async function m05Revision(
  owner: Owner,
  input: {
    assignmentId: string;
    teacherId: string;
    title: string;
    changeKind?: "MINOR" | "MAJOR";
  },
) {
  const assignment = await owner.assignment.findUniqueOrThrow({
    where: { id: input.assignmentId },
    include: { revisions: { orderBy: { number: "desc" }, take: 1 } },
  });
  const last = assignment.revisions[0]!;
  return owner.$transaction(async (tx) => {
    const revision = await tx.assignmentRevision.create({
      data: {
        workspaceId: assignment.workspaceId,
        assignmentId: assignment.id,
        number: last.number + 1,
        title: input.title,
        body: last.body,
        gradeMode: last.gradeMode,
        maxScore: last.maxScore,
        changeKind: input.changeKind ?? "MAJOR",
        changeNote: "Đổi yêu cầu phần 2",
        publishedAt: new Date(),
        publishedById: input.teacherId,
        createdById: input.teacherId,
      },
    });
    await tx.assignment.update({
      where: { id: assignment.id },
      data: { currentRevisionId: revision.id },
    });
    return revision;
  });
}

/** Một lần nộp: nháp hoặc đã nộp (thành lần hiện hành, thay lần trước). */
export async function m05Attempt(
  owner: Owner,
  input: {
    targetId: string;
    state?: "DRAFT" | "SUBMITTED";
    text?: string;
    late?: boolean;
    submittedAt?: Date;
    assetIds?: string[];
  },
) {
  const target = await owner.assignmentTarget.findUniqueOrThrow({
    where: { id: input.targetId },
    include: { assignment: true, submission: true },
  });
  const { workspaceId } = target;
  const submitted = input.state !== "DRAFT";
  return owner.$transaction(async (tx) => {
    const submission =
      target.submission ??
      (await tx.submission.create({
        data: { workspaceId, targetId: target.id, code: code("BN") },
      }));
    const number =
      (await tx.submissionAttempt.count({
        where: { submissionId: submission.id },
      })) + 1;
    const attempt = await tx.submissionAttempt.create({
      data: {
        workspaceId,
        submissionId: submission.id,
        number,
        revisionId: target.assignment.currentRevisionId!,
        text: input.text ?? `Bài làm lần ${number}`,
      },
    });
    for (const [position, assetId] of (input.assetIds ?? []).entries())
      await tx.submissionFile.create({
        data: { workspaceId, attemptId: attempt.id, assetId, position },
      });
    if (!submitted) {
      await tx.submission.update({
        where: { id: submission.id },
        data: { draftAttemptId: attempt.id },
      });
      return attempt;
    }
    if (submission.currentAttemptId)
      await tx.submissionAttempt.updateMany({
        where: { id: submission.currentAttemptId, state: "SUBMITTED" },
        data: { state: "SUPERSEDED" },
      });
    const row = await tx.submissionAttempt.update({
      where: { id: attempt.id },
      data: {
        state: "SUBMITTED",
        submittedAt: input.submittedAt ?? new Date(),
        late: input.late ?? false,
      },
    });
    await tx.submission.update({
      where: { id: submission.id },
      data: { currentAttemptId: attempt.id },
    });
    return row;
  });
}

/** Bản chấm nháp hoặc đã trả của một lần nộp. */
export async function m05Grade(
  owner: Owner,
  input: {
    attemptId: string;
    teacherId: string;
    state?: "DRAFT" | "RETURNED";
    mode?: GradeMode;
    score?: number | null;
    maxScore?: number;
    passed?: boolean | null;
    feedback?: string;
    changeReason?: string;
    returnedAt?: Date;
    assetIds?: string[];
  },
) {
  const attempt = await owner.submissionAttempt.findUniqueOrThrow({
    where: { id: input.attemptId },
  });
  const mode = input.mode ?? "NUMERIC";
  const number =
    (await owner.gradeRevision.count({ where: { attemptId: attempt.id } })) + 1;
  return owner.$transaction(async (tx) => {
    const grade = await tx.gradeRevision.create({
      data: {
        workspaceId: attempt.workspaceId,
        attemptId: attempt.id,
        number,
        mode,
        score: mode === "NUMERIC" ? (input.score ?? 8) : null,
        maxScore: mode === "NUMERIC" ? (input.maxScore ?? 10) : null,
        passed: mode === "PASS_FAIL" ? (input.passed ?? true) : null,
        feedback: input.feedback ?? "Làm tốt.",
        changeReason: input.changeReason ?? (number > 1 ? "Sửa điểm" : null),
        graderId: input.teacherId,
      },
    });
    for (const [position, assetId] of (input.assetIds ?? []).entries())
      await tx.gradeAttachment.create({
        data: {
          workspaceId: attempt.workspaceId,
          gradeRevisionId: grade.id,
          assetId,
          position,
        },
      });
    if (input.state === "DRAFT") return grade;
    return tx.gradeRevision.update({
      where: { id: grade.id },
      data: { state: "RETURNED", returnedAt: input.returnedAt ?? new Date() },
    });
  });
}

/** Yêu cầu nộp lại đang mở; lần hiện hành chuyển sang "được giữ". */
export async function m05Resubmit(
  owner: Owner,
  input: { targetId: string; teacherId: string; dueAt?: Date | null },
) {
  const submission = await owner.submission.findFirstOrThrow({
    where: { targetId: input.targetId },
  });
  return owner.$transaction(async (tx) => {
    await tx.submissionAttempt.update({
      where: { id: submission.currentAttemptId! },
      data: { state: "RETAINED" },
    });
    return tx.resubmitRequest.create({
      data: {
        workspaceId: submission.workspaceId,
        targetId: input.targetId,
        previousAttemptId: submission.currentAttemptId!,
        dueAt: input.dueAt ?? null,
        reason: "Làm lại phần 2",
        createdById: input.teacherId,
      },
    });
  });
}

/** Học viên đã nộp lại theo yêu cầu: lần trước được giữ, lần mới là hiện hành. */
export async function m05Resubmitted(
  owner: Owner,
  input: { targetId: string; teacherId: string; text?: string },
) {
  const request = await m05Resubmit(owner, input);
  const attempt = await m05Attempt(owner, input);
  await owner.resubmitRequest.update({
    where: { id: request.id },
    data: { status: "FULFILLED", resolvedAt: new Date() },
  });
  return attempt;
}

/** Tệp `READY` chỉ có hàng trong database (không có byte trên kho). */
export async function m05Asset(
  owner: Owner,
  input: {
    workspaceId: string;
    createdById: string;
    purpose: "SUBMISSION_FILE" | "GRADE_FILE";
    status?: "PENDING" | "READY";
    bytes?: number;
  },
) {
  const id = `it${randomUUID().replaceAll("-", "").slice(0, 20)}`;
  const ready = (input.status ?? "READY") === "READY";
  const bytes = BigInt(input.bytes ?? 1000);
  return owner.mediaAsset.create({
    data: {
      id,
      workspaceId: input.workspaceId,
      purpose: input.purpose,
      status: ready ? "READY" : "PENDING",
      objectKey: `ws/${input.workspaceId}/o/${id}`,
      derivedObjectKey: ready ? `ws/${input.workspaceId}/r/${id}` : null,
      extension: "pdf",
      declaredMime: "application/pdf",
      detectedMime: ready ? "application/pdf" : null,
      expectedBytes: bytes,
      bytes: ready ? bytes : null,
      checksumSha256: ready ? "a".repeat(64) : null,
      formatGroup: "PDF",
      scanResult: ready ? "SKIPPED_SCAN_DISABLED" : null,
      readyAt: ready ? new Date() : null,
      createdById: input.createdById,
    },
  });
}
