/**
 * Soạn đề (thiết kế 8.1): tạo, tự lưu, nhân bản, xóa nháp; bản sửa đề của bài đã
 * công bố (8.7) tự lưu ở cùng chỗ. Mọi lệnh khóa bài nên hai tab không ghi đè
 * nhau; lệch phiên bản → `ASSIGNMENT_DRAFT_STALE`.
 *
 * Phiên bản dùng để so (`expectedVersion` của trình soạn):
 * - bài nháp: `Assignment.version` (đề và phần giao bài lưu chung một lần);
 * - bài đã công bố: `AssignmentRevision.version` của bản sửa, 0 khi chưa có —
 *   đổi hạn hay đóng bài ở nơi khác không làm hỏng phần đang soạn. Số này bắt
 *   đầu lại với mỗi bản sửa nên luôn so kèm `draftToken`.
 */
import type { Prisma } from "@qllh/database";
import {
  assignmentCopySchema,
  assignmentCreateSchema,
  assignmentDiscardSchema,
  assignmentDraftSchema,
  assignmentFileProblem,
  assignmentRevisionDraftSchema,
  assignmentRecoverySchema,
  assignmentStage,
  assignmentDeleteSchema,
  DomainError,
  M05_EVENTS,
  M05_LIMITS,
  normalizeName,
  quizMedia,
  quizTextLength,
  quizTotal,
  type AssignmentContentInput,
} from "@qllh/domain";
import { withIdempotency, type IdempotencyOptions } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import { createFolder } from "../../m04/library/folders";
import { nextAssignmentCode } from "../shared/codes";
import { dbNow, lockAssignment, teacherTransaction } from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import {
  assertClassOpen,
  assertDraftToken,
  assertExpected,
  assignmentLimits,
  assignmentSearchText,
  draftTokenOf,
  filesByVersion,
  hasGrades,
  loadClass,
  lockClassShared,
  memberDto,
  memberSelect,
  readQuiz,
  quizJson,
  quizMediaMatches,
  readLinks,
  revisionFiles,
  writeRevision,
  type AssignmentLimits,
  type Scope,
} from "./common";

/** Thư mục kho chứa tệp tải lên trong trình soạn đề (Q02). */
export const ASSIGNMENT_FOLDER_NAME = "Tệp bài tập";

import {
  assertReleaseId,
  configDifferences,
  draftSettings,
  pendingRelease,
  pendingSchedule,
  releaseAttachments,
  releasePreview,
  sameContent,
  stopRelease,
} from "./release-store";

function quizCreationAllowed(classId: string) {
  const configured = process.env.M05_QUIZ_CLASS_IDS;
  return configured === undefined
    ? process.env.NODE_ENV !== "production"
    : configured
        .split(",")
        .some((value) => value.trim() === classId || value.trim() === "*");
}

const invalid = (field: string, details?: Record<string, unknown>) =>
  new DomainError("VALIDATION_ERROR", undefined, 400, { field, ...details });

/** Buổi gắn được bài: cùng lớp, chưa hủy, chưa đủ 20 bài (thiết kế 12.4). */
export async function assertLesson(
  { tx, workspaceId }: Scope,
  classId: string,
  lessonId: string,
  assignmentId?: string,
) {
  // Đếm và gắn theo lượt: hai tab cùng gắn không vượt giới hạn của buổi.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`m05.lesson:${lessonId}`}))`;
  const lesson = await tx.lesson.findFirst({
    where: { id: lessonId, workspaceId, classId },
    select: { id: true, status: true },
  });
  if (!lesson) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
  if (lesson.status === "CANCELLED")
    throw new DomainError("LESSON_STATE_INVALID", undefined, 409);
  const count = await tx.assignment.count({
    where: {
      workspaceId,
      classId,
      OR: [
        { lessonId },
        { releases: { some: { ...pendingSchedule, lessonId } } },
      ],
      ...(assignmentId ? { id: { not: assignmentId } } : {}),
    },
  });
  if (count >= M05_LIMITS.assignmentsPerLesson)
    throw m05Error("ASSIGNMENT_STATE_INVALID", {
      reason: "LESSON_FULL",
      limit: M05_LIMITS.assignmentsPerLesson,
    });
}

// ---------------------------------------------------------------------------
// Tạo, nhân bản, xóa
// ---------------------------------------------------------------------------

async function insertAssignment(
  { tx, workspaceId }: Scope,
  actor: M02Actor,
  input: {
    classId: string;
    lessonId: string | null;
    data?: Partial<Prisma.AssignmentUncheckedCreateInput>;
    revision?: Partial<Prisma.AssignmentRevisionUncheckedCreateInput>;
  },
) {
  const code = await nextAssignmentCode(tx, workspaceId);
  const title = input.revision?.title ?? "";
  const assignment = await tx.assignment.create({
    data: {
      workspaceId,
      classId: input.classId,
      lessonId: input.lessonId,
      code,
      allowedForms: ["TEXT", "FILE"],
      searchText: assignmentSearchText(code, title),
      createdById: actor.id,
      ...input.data,
    },
  });
  const revision = await tx.assignmentRevision.create({
    data: {
      gradeMode: "NUMERIC",
      maxScore: M05_LIMITS.defaultMaxScore,
      ...input.revision,
      workspaceId,
      assignmentId: assignment.id,
      number: 1,
      changeKind: "INITIAL",
      createdById: actor.id,
    },
  });
  await tx.assignment.update({
    where: { id: assignment.id },
    data: { draftRevisionId: revision.id },
  });
  return { assignment, revision };
}

export async function createAssignment(
  actor: M02Actor,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  const input = assignmentCreateSchema.parse(rawInput);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m05.assignment.create",
      key: options?.idempotencyKey,
      payload: input,
    },
    (guard) =>
      teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
        guard(tx, async () => {
          const scope = { tx, workspaceId };
          const klass = await lockClassShared(scope, input.classId);
          assertClassOpen(klass.status);
          const lessonId = input.lessonId ?? null;
          if (lessonId) await assertLesson(scope, klass.id, lessonId);
          const { assignment } = await insertAssignment(scope, actor, {
            classId: klass.id,
            lessonId,
          });
          await recordM05(tx, {
            event: M05_EVENTS.assignmentCreated,
            actorId: actor.id,
            workspaceId,
            requestId: actor.requestId,
            targetType: "Assignment",
            targetId: assignment.id,
            after: { classId: klass.id, lessonId },
          });
          await signalAssignment(tx, assignment.id, "assignments_changed", {
            teacherOnly: true,
          });
          return { id: assignment.id, code: assignment.code };
        }),
      ),
  );
}

/**
 * Nhân bản (ASSIGNMENT-021): bài nháp mới, sao chép đề đang dùng và cấu hình
 * chấm; không sao chép đối tượng, hạn, buổi, bài nộp, điểm. Tệp đã bỏ khỏi kho
 * thì bỏ qua và báo số lượng.
 */
export async function copyAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  const input = assignmentCopySchema.parse(rawInput ?? {});
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m05.assignment.copy",
      key: options?.idempotencyKey,
      payload: { assignmentId, ...input },
    },
    (guard) =>
      teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
        guard(tx, async () => {
          const scope = { tx, workspaceId };
          const locked = input.recoveryReleaseId
            ? await lockAssignment(scope, assignmentId)
            : null;
          const source = await tx.assignment.findFirst({
            where: { id: assignmentId, workspaceId },
            include: { currentRevision: true, draftRevision: true },
          });
          const from = locked
            ? (source?.draftRevision ?? source?.currentRevision)
            : (source?.currentRevision ?? source?.draftRevision);
          if (!source || !from) throw m05Error("ASSIGNMENT_NOT_FOUND");
          const klass = locked
            ? locked.classroom
            : await lockClassShared(scope, input.classId ?? source.classId);
          const classId = locked
            ? locked.classId
            : (input.classId ?? source.classId);
          assertClassOpen(klass.status);
          const saved =
            input.recoveryReleaseId &&
            (await tx.assignmentRelease.findFirst({
              where: {
                workspaceId,
                assignmentId,
                id: input.recoveryReleaseId,
                status: "PUBLISHED",
                recoveryHandledAt: null,
              },
              select: { id: true, recovery: true },
            }));
          const recovery =
            saved && assignmentRecoverySchema.safeParse(saved.recovery);
          if (input.recoveryReleaseId && !recovery)
            throw m05Error("ASSIGNMENT_DRAFT_STALE");
          const config =
            recovery && recovery.success ? recovery.data.settings : null;
          if (input.recoveryReleaseId && !config)
            throw m05Error("ASSIGNMENT_DRAFT_STALE");
          if (config?.lessonId)
            await assertLesson(scope, classId, config.lessonId);
          const quiz = readQuiz(from.quiz);
          if (quiz && !quizCreationAllowed(classId)) throw invalid("quiz");
          const files = await revisionFiles(scope, from.id);
          const usable = files.filter((file) => file.fileState === "READY");
          const usableVersions = new Set(
            usable.map(({ versionId }) => versionId),
          );
          const copiedQuiz = quiz && {
            ...quiz,
            groups: quiz.groups.map((group) => ({
              ...group,
              media: group.media.filter(({ versionId }) =>
                usableVersions.has(versionId),
              ),
            })),
            questions: quiz.questions.map((question) => ({
              ...question,
              media: question.media.filter(({ versionId }) =>
                usableVersions.has(versionId),
              ),
            })),
          };
          if (config && files.length !== usable.length)
            throw m05Error("ASSIGNMENT_NOT_PUBLISHABLE", {
              issues: ["FILE_ERROR"],
            });
          const { assignment, revision } = await insertAssignment(
            scope,
            actor,
            {
              classId,
              lessonId: config?.lessonId ?? null,
              data: {
                kind: config?.kind ?? source.kind,
                allowedForms: config?.allowedForms ?? source.allowedForms,
                allowLate: config?.allowLate ?? source.allowLate,
                notifyOnPublish:
                  config?.notifyOnPublish ?? source.notifyOnPublish,
                ...(config
                  ? {
                      scope: config.scope,
                      draftMembershipIds: config.membershipIds,
                      dueAt: config.dueAt,
                    }
                  : {}),
              },
              revision: {
                title: from.title,
                body: from.body,
                links: from.links as Prisma.InputJsonValue,
                gradeMode: from.gradeMode,
                maxScore: from.maxScore,
                quiz: quizJson(copiedQuiz),
              },
            },
          );
          if (usable.length)
            await tx.assignmentAttachment.createMany({
              data: usable.map((file, position) => ({
                workspaceId,
                revisionId: revision.id,
                versionId: file.versionId,
                caption: file.caption || null,
                position,
              })),
            });
          if (saved && config)
            await tx.assignmentRelease.update({
              where: { id: saved.id },
              data: { recoveryHandledAt: await dbNow(tx) },
            });
          await recordM05(tx, {
            event: M05_EVENTS.assignmentCreated,
            actorId: actor.id,
            workspaceId,
            requestId: actor.requestId,
            targetType: "Assignment",
            targetId: assignment.id,
            after: {
              classId,
              copiedFrom: source.id,
              recoveryReleaseId: input.recoveryReleaseId,
            },
          });
          await signalAssignment(tx, assignment.id, "assignments_changed", {
            teacherOnly: true,
          });
          return {
            id: assignment.id,
            code: assignment.code,
            skippedFiles: files.length - usable.length,
          };
        }),
      ),
  );
}

async function deleteRevision({ tx, workspaceId }: Scope, revisionId: string) {
  await tx.assignmentAttachment.deleteMany({
    where: { workspaceId, revisionId },
  });
  await tx.assignmentRevision.delete({ where: { id: revisionId } });
}

/**
 * Xóa hẳn bài nháp chưa từng công bố (ASSIGNMENT-023). Tệp vẫn ở kho. Chỉ xóa
 * đúng bản người dùng đang thấy: nơi khác vừa lưu thì báo lệch phiên bản.
 */
export async function deleteAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentDeleteSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      if (row.status !== "DRAFT")
        throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
      assertClassOpen(row.classroom.status);
      assertExpected(row.version, input.expectedVersion);
      assertDraftToken(row, input.draftToken);
      const pending = await pendingRelease(scope, row.id);
      assertReleaseId(pending, input.releaseId ?? null);
      if (pending && !input.draftToken)
        throw m05Error("ASSIGNMENT_DRAFT_STALE");
      if (pending)
        await stopRelease(
          scope,
          { ...pending, classId: row.classId },
          { actorId: actor.id, requestId: actor.requestId },
          "CANCELLED",
          ["DRAFT_DELETED"],
          false,
        );
      else
        await signalAssignment(tx, row.id, "assignments_changed", {
          teacherOnly: true,
        });
      await tx.assignment.update({
        where: { id: row.id },
        data: {
          draftRevisionId: null,
          scheduledPublishAt: null,
          scheduledById: null,
        },
      });
      if (row.draftRevisionId) await deleteRevision(scope, row.draftRevisionId);
      await tx.assignment.delete({ where: { id: row.id } });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentDeleted,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        before: { classId: row.classId, code: row.code },
      });
      return { id: row.id, classId: row.classId };
    }),
  );
}

// ---------------------------------------------------------------------------
// Trình soạn
// ---------------------------------------------------------------------------

/** Mọi thứ trình soạn cần trong một lần đọc. */
export async function getAssignmentEditor(
  actor: M02Actor,
  assignmentId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await tx.assignment.findFirst({
        where: { id: assignmentId, workspaceId },
        include: { currentRevision: true, draftRevision: true },
      });
      const revision = row?.draftRevision ?? row?.currentRevision;
      if (!row || !revision) throw m05Error("ASSIGNMENT_NOT_FOUND");
      const drafting = row.status === "DRAFT";
      const [
        klass,
        limits,
        files,
        gradeLocked,
        submitted,
        members,
        lessons,
        pending,
        recovered,
      ] = await Promise.all([
        loadClass(scope, row.classId),
        assignmentLimits(tx),
        revisionFiles(scope, revision.id),
        drafting ? false : hasGrades(scope, row.id),
        drafting ? 0 : countSubmitted(scope, row.id),
        tx.membership.findMany({
          where: {
            workspaceId,
            classId: row.classId,
            status: { in: ["ACTIVE", "PAUSED"] },
          },
          select: memberSelect,
        }),
        tx.lesson.findMany({
          where: {
            workspaceId,
            classId: row.classId,
            OR: [
              { status: { not: "CANCELLED" } },
              ...(row.lessonId ? [{ id: row.lessonId }] : []),
            ],
          },
          select: { id: true, code: true, title: true, startsAt: true },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        }),
        drafting ? pendingRelease(scope, row.id) : null,
        drafting
          ? null
          : tx.assignmentRelease.findFirst({
              where: {
                workspaceId,
                assignmentId: row.id,
                status: "PUBLISHED",
                recoveryHandledAt: null,
              },
              select: { id: true, recovery: true },
            }),
      ]);
      const hasUnscheduledChanges = pending
        ? configDifferences(draftSettings(row), pending).length > 0 ||
          !sameContent(
            revision,
            await releaseAttachments(scope, revision.id),
            pending,
          )
        : false;
      const recovery = assignmentRecoverySchema.safeParse(recovered?.recovery);
      const scheduledPublishAt = pending?.publishAt ?? null;
      const pinnedFiles =
        pending &&
        (await filesByVersion(
          scope,
          pending.attachments.map((file) => file.versionId),
        ));
      return {
        id: row.id,
        code: row.code,
        stage: assignmentStage({ ...row, scheduledPublishAt }),
        /** Bài đã công bố: đang soạn bản sửa (có thể chưa có gì thay đổi). */
        revising: !drafting,
        hasDraft: row.draftRevisionId !== null,
        version: drafting ? row.version : (row.draftRevision?.version ?? 0),
        draftToken: draftTokenOf(row),
        assignmentVersion: row.version,
        scheduledPublishAt,
        release:
          pending && pinnedFiles
            ? {
                ...releasePreview(pending),
                files: pending.attachments.flatMap(({ versionId, caption }) => {
                  const file = pinnedFiles.get(versionId);
                  return file ? [{ ...file, caption: caption ?? "" }] : [];
                }),
              }
            : null,
        hasUnscheduledChanges,
        unappliedChanges:
          recovery.success && recovered
            ? { id: recovered.id, ...recovery.data }
            : null,
        publishFailureReasons: row.publishFailureReasons,
        /** Lần hẹn gần nhất không thành, chưa hẹn lại hay công bố. */
        publishFailedAt: row.publishFailedAt,
        updatedAt: revision.updatedAt,
        workspaceWritable:
          (
            await tx.workspace.findFirst({
              where: { id: workspaceId },
              select: { status: true },
            })
          )?.status === "ACTIVE",
        gradeLocked,
        quizCreationAllowed: quizCreationAllowed(row.classId),
        currentQuiz: readQuiz(row.currentRevision?.quiz),
        submittedCount: submitted,
        class: klass,
        content: {
          title: revision.title,
          quiz: readQuiz(revision.quiz),
          body: revision.body,
          links: readLinks(revision.links),
          gradeMode: revision.gradeMode,
          maxScore:
            revision.maxScore === null ? null : Number(revision.maxScore),
        },
        files,
        settings: {
          kind: row.kind,
          scope: row.scope,
          membershipIds: row.draftMembershipIds,
          lessonId: row.lessonId,
          allowedForms: row.allowedForms,
          dueAt: row.dueAt,
          allowLate: row.allowLate,
          notifyOnPublish: row.notifyOnPublish,
        },
        members: members
          .map(memberDto)
          .sort((a, b) => a.name.localeCompare(b.name, "vi")),
        lessons,
        limits,
      };
    },
  );
}
export type AssignmentEditor = Awaited<ReturnType<typeof getAssignmentEditor>>;

export function countSubmitted(
  { tx, workspaceId }: Scope,
  assignmentId: string,
) {
  return tx.assignmentTarget.count({
    where: {
      workspaceId,
      assignmentId,
      revokedAt: null,
      submission: { is: { currentAttemptId: { not: null } } },
    },
  });
}

/**
 * Kiểm nội dung trước khi lưu. Tệp mới gắn phải còn dùng được; tệp đã gắn từ
 * trước mà vừa hỏng thì vẫn cho lưu phần chữ, lúc công bố mới chặn.
 */
async function assertContent(
  scope: Scope,
  input: AssignmentContentInput,
  limits: AssignmentLimits,
  attachedVersionIds: ReadonlySet<string>,
) {
  if (
    input.body.length + (input.quiz ? quizTextLength(input.quiz) : 0) >
    limits.maxBodyChars
  )
    throw invalid("body", { limit: limits.maxBodyChars });
  if (input.links.length > limits.maxLinks)
    throw invalid("links", { limit: limits.maxLinks });
  if (input.maxScore !== null && input.maxScore > limits.maxScore)
    throw invalid("maxScore", { limit: limits.maxScore });
  const files = await filesByVersion(
    scope,
    input.attachments.map((row) => row.versionId),
  );
  for (const { versionId } of input.attachments) {
    const file = files.get(versionId);
    if (
      !file ||
      (!attachedVersionIds.has(versionId) &&
        (file.fileState === "ERROR" || file.fileState === "TRASHED"))
    )
      throw invalid("attachments", { versionId });
  }
  if (
    input.quiz &&
    quizMedia(input.quiz).some((media) => {
      const file = files.get(media.versionId);
      return !file || !quizMediaMatches(file, media);
    })
  )
    throw invalid("attachments");
  const added = input.attachments.some(
    (row) => !attachedVersionIds.has(row.versionId),
  );
  const problem = assignmentFileProblem([...files.values()], limits);
  // Admin vừa hạ giới hạn: không chặn lưu chữ, chỉ chặn gắn thêm.
  if (problem && added) throw m05Error("ASSIGNMENT_FILE_LIMIT", problem);
}

async function attachedVersions(
  { tx, workspaceId }: Scope,
  revisionId: string | null | undefined,
) {
  if (!revisionId) return new Set<string>();
  const rows = await tx.assignmentAttachment.findMany({
    where: { workspaceId, revisionId },
    select: { versionId: true },
  });
  return new Set(rows.map((row) => row.versionId));
}

/** `PUT /assignments/{id}/draft`: tự lưu đề nháp hoặc bản sửa đề. */
export async function saveAssignmentDraft(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      assertClassOpen(row.classroom.status);
      const limits = await assignmentLimits(tx);
      const saved =
        row.status === "DRAFT"
          ? await saveNewDraft(scope, row, rawInput, limits)
          : await saveRevisionDraft(scope, actor, row, rawInput, limits);
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: true,
      });
      return saved;
    }),
  );
}

type Locked = Awaited<ReturnType<typeof lockAssignment>>;

async function saveNewDraft(
  scope: Scope,
  row: Locked,
  rawInput: unknown,
  limits: AssignmentLimits,
) {
  const { tx, workspaceId } = scope;
  const input = assignmentDraftSchema.parse(rawInput);
  assertDraftToken(row, input.draftToken);
  assertExpected(row.version, input.expectedVersion);
  if (!row.draftRevisionId) throw m05Error("ASSIGNMENT_NOT_FOUND");
  const prior = await tx.assignmentRevision.findUniqueOrThrow({
    where: { id: row.draftRevisionId },
    select: { quiz: true },
  });
  if (input.quiz === undefined) input.quiz = readQuiz(prior.quiz);
  if (input.quiz) {
    input.gradeMode = "NUMERIC";
    input.maxScore =
      quizTotal(input.quiz) / 100 ||
      Math.min(limits.maxScore, M05_LIMITS.defaultMaxScore);
  }
  if (input.quiz && !readQuiz(prior.quiz) && !quizCreationAllowed(row.classId))
    throw invalid("quiz");
  await assertContent(
    scope,
    input,
    limits,
    await attachedVersions(scope, row.draftRevisionId),
  );
  if (input.lessonId && input.lessonId !== row.lessonId)
    await assertLesson(scope, row.classId, input.lessonId, row.id);
  const members = input.membershipIds.length
    ? await tx.membership.findMany({
        where: {
          workspaceId,
          classId: row.classId,
          id: { in: input.membershipIds },
        },
        select: { id: true },
      })
    : [];
  const known = new Set(members.map((member) => member.id));
  await writeRevision(scope, row.draftRevisionId, input);
  const updated = await tx.assignment.update({
    where: { id: row.id },
    data: {
      kind: input.kind,
      scope: input.scope,
      // Người đã rời lớp bị bỏ lặng lẽ; công bố kiểm lại ai còn đang học.
      draftMembershipIds: input.membershipIds.filter((id) => known.has(id)),
      lessonId: input.lessonId,
      allowedForms: input.allowedForms,
      dueAt: input.dueAt,
      allowLate: input.allowLate,
      notifyOnPublish: input.notifyOnPublish,
      searchText: assignmentSearchText(row.code, input.title),
      version: { increment: 1 },
    },
    select: { version: true, updatedAt: true },
  });
  return { ...updated, draftToken: draftTokenOf(row) };
}

async function saveRevisionDraft(
  scope: Scope,
  actor: M02Actor,
  row: Locked,
  rawInput: unknown,
  limits: AssignmentLimits,
) {
  const { tx, workspaceId } = scope;
  const input = assignmentRevisionDraftSchema.parse(rawInput);
  if (row.status !== "PUBLISHED") throw m05Error("ASSIGNMENT_NOT_OPEN");
  assertDraftToken(row, input.draftToken);
  const draft = row.draftRevisionId
    ? await tx.assignmentRevision.findFirstOrThrow({
        where: { id: row.draftRevisionId, workspaceId },
      })
    : null;
  if ((draft?.version ?? 0) !== input.expectedVersion)
    throw m05Error("ASSIGNMENT_DRAFT_STALE", {
      currentVersion: draft?.version ?? 0,
    });
  const current = await tx.assignmentRevision.findUniqueOrThrow({
    where: { id: row.currentRevisionId ?? "" },
  });
  const currentQuiz = readQuiz(current.quiz);
  input.quiz ??= readQuiz(draft?.quiz ?? current.quiz);
  if (Boolean(input.quiz) !== Boolean(currentQuiz)) throw invalid("quiz");
  if (input.quiz) {
    input.gradeMode = "NUMERIC";
    input.maxScore =
      quizTotal(input.quiz) / 100 ||
      Math.min(limits.maxScore, M05_LIMITS.defaultMaxScore);
  }
  await assertContent(
    scope,
    input,
    limits,
    await attachedVersions(scope, draft?.id ?? row.currentRevisionId),
  );
  await assertGradeConfig(scope, row, input);
  let revisionId = draft?.id;
  if (!revisionId) {
    const last = await tx.assignmentRevision.aggregate({
      where: { workspaceId, assignmentId: row.id },
      _max: { number: true },
    });
    const created = await tx.assignmentRevision.create({
      data: {
        workspaceId,
        assignmentId: row.id,
        number: (last._max.number ?? 0) + 1,
        // Loại sửa thật do giáo viên chọn lúc đăng bản sửa.
        changeKind: "MINOR",
        gradeMode: input.gradeMode,
        maxScore: input.maxScore,
        createdById: actor.id,
      },
    });
    revisionId = created.id;
    await tx.assignment.update({
      where: { id: row.id },
      data: { draftRevisionId: revisionId },
    });
  }
  await writeRevision(scope, revisionId, input);
  const saved = await tx.assignmentRevision.findFirstOrThrow({
    where: { id: revisionId, workspaceId },
    select: { version: true, updatedAt: true },
  });
  return {
    ...saved,
    draftToken: draftTokenOf({ ...row, draftRevisionId: revisionId }),
  };
}

/** Đã có bản chấm thì không đổi chế độ/thang (`GRADE_CONFIG_LOCKED`). */
export async function assertGradeConfig(
  scope: Scope,
  row: { id: string; currentRevisionId: string | null },
  next: { gradeMode: string; maxScore: Prisma.Decimal | number | null },
) {
  const current = await scope.tx.assignmentRevision.findFirstOrThrow({
    where: { id: row.currentRevisionId ?? "", workspaceId: scope.workspaceId },
    select: { gradeMode: true, maxScore: true },
  });
  const same =
    current.gradeMode === next.gradeMode &&
    (current.maxScore === null ? null : Number(current.maxScore)) ===
      (next.maxScore === null ? null : Number(next.maxScore));
  if (!same && (await hasGrades(scope, row.id)))
    throw m05Error("GRADE_CONFIG_LOCKED");
}

/** Bỏ bản sửa đề chưa đăng; học viên vẫn đang xem bản hiện hành. */
export async function discardAssignmentRevision(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentDiscardSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      if (row.status !== "DRAFT") assertDraftToken(row, input.draftToken);
      if (row.status === "DRAFT" || !row.draftRevisionId)
        throw m05Error("ASSIGNMENT_STATE_INVALID");
      const draft = await tx.assignmentRevision.findFirstOrThrow({
        where: { id: row.draftRevisionId, workspaceId },
        select: { version: true, number: true },
      });
      assertExpected(draft.version, input.expectedVersion);
      await tx.assignment.update({
        where: { id: row.id },
        data: { draftRevisionId: null },
      });
      await deleteRevision(scope, row.draftRevisionId);
      await recordM05(tx, {
        event: M05_EVENTS.assignmentRevisionDiscarded,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        before: { number: draft.number },
      });
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: true,
      });
      return { id: row.id };
    }),
  );
}

/**
 * Thư mục "Tệp bài tập" ngay dưới gốc kho; tạo khi dùng lần đầu. Giáo viên đổi
 * tên hay chuyển đi thì lần sau tạo lại thư mục mới (Q02).
 */
export async function ensureAssignmentFolder(actor: M02Actor) {
  const find = () =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      tx.folder.findFirst({
        where: {
          workspaceId,
          trashedAt: null,
          parent: { isRoot: true },
          normalizedName: normalizeName(ASSIGNMENT_FOLDER_NAME),
        },
        select: { id: true },
      }),
    );
  const existing = await find();
  if (existing) return { folderId: existing.id };
  try {
    const created = await createFolder(actor, { name: ASSIGNMENT_FOLDER_NAME });
    return { folderId: created.id };
  } catch (error) {
    // Hai tệp đầu tiên tải cùng lúc: bên kia vừa tạo.
    const other = await find();
    if (other) return { folderId: other.id };
    throw error;
  }
}
