/** Một đường công bố, dùng chung cho giao ngay và giao theo lịch (ADR 0016). */
import type { Prisma } from "@qllh/database";
import {
  assignmentPublishSchema,
  assignmentReleaseCommandSchema,
  assignmentScheduleSchema,
  classAllows,
  DomainError,
  M05_EVENTS,
  publishIssues,
  type AssignmentIssue,
} from "@qllh/domain";
import type { M02Actor } from "../../m02/shared";
import { createId } from "../../m01/shared";
import { lockLibrary } from "../../m04/library/common";
import {
  dbNow,
  lockAssignment,
  teacherTransaction,
  workspaceIsActive,
} from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import {
  assertClassOpen,
  assertDraftToken,
  assertExpected,
  assignmentLimits,
  assignmentSearchText,
  contentFacts,
  filesByVersion,
  readLinks,
  readQuiz,
  quizJson,
  writeRevision,
  type Doer,
  type Scope,
} from "./common";
import {
  assertReleaseId,
  configDifferences,
  draftSettings,
  finishRelease,
  pendingRelease,
  releaseAttachments,
  releaseSettings,
  sameContent,
  stopRelease,
  type AssignmentSettings,
  type Release,
  type ReleaseAttachment,
} from "./release-store";

type Locked = Awaited<ReturnType<typeof lockAssignment>>;
type Content = Pick<
  Release,
  "title" | "body" | "links" | "gradeMode" | "maxScore" | "quiz"
>;

async function loadDraft(scope: Scope, row: Locked) {
  const { tx, workspaceId } = scope;
  const revision = await tx.assignmentRevision.findFirst({
    where: { id: row.draftRevisionId ?? "", workspaceId },
  });
  if (!revision) throw m05Error("ASSIGNMENT_NOT_FOUND");
  return {
    revision,
    attachments: await releaseAttachments(scope, revision.id),
  };
}

function checkDraftStatus(row: Locked) {
  if (row.status !== "DRAFT") throw m05Error("ASSIGNMENT_ALREADY_PUBLISHED");
}

async function inspect(
  scope: Scope,
  row: Locked,
  settings: AssignmentSettings,
  content: Content,
  attachments: readonly ReleaseAttachment[],
  publishAt: Date | null,
) {
  const { tx, workspaceId } = scope;
  await lockLibrary(tx, workspaceId);
  const fileIndex = await filesByVersion(
    scope,
    attachments.map((file) => file.versionId),
  );
  const files = attachments.flatMap(({ versionId }) => {
    const file = fileIndex.get(versionId);
    return file ? [file] : [];
  });
  const membershipIds = (
    await tx.membership.findMany({
      where: {
        workspaceId,
        classId: row.classId,
        status: "ACTIVE",
        ...(settings.scope === "INDIVIDUAL"
          ? { id: { in: settings.membershipIds } }
          : {}),
      },
      select: { id: true },
      orderBy: { id: "asc" },
    })
  ).map(({ id }) => id);
  const lesson =
    settings.lessonId &&
    (await tx.lesson.findFirst({
      where: { id: settings.lessonId, workspaceId, classId: row.classId },
      select: { status: true },
    }));
  const limits = await assignmentLimits(tx);
  const now = await dbNow(tx);
  const issues = publishIssues(
    {
      ...contentFacts(content, files, limits),
      classStatus: row.classroom.status,
      scope: settings.scope,
      activeStudents: membershipIds.length,
      allowedForms: settings.allowedForms,
      dueAt: settings.dueAt,
      publishAt,
    },
    limits,
    now,
  );
  if (settings.lessonId && !lesson) issues.unshift("LINKED_LESSON_MISSING");
  if (lesson && lesson.status === "CANCELLED")
    issues.unshift("LINKED_LESSON_CANCELLED");
  if (files.length !== attachments.length) issues.unshift("FILE_ERROR");
  return { issues: [...new Set(issues)], membershipIds, now };
}

function assertPublishable(issues: AssignmentIssue[]) {
  if (issues.length) throw m05Error("ASSIGNMENT_NOT_PUBLISHABLE", { issues });
}

function copyContent(content: Content) {
  return {
    title: content.title.trim(),
    body: content.body,
    links: content.links as Prisma.InputJsonValue,
    gradeMode: content.gradeMode,
    quiz: quizJson(readQuiz(content.quiz)),
    maxScore: content.maxScore,
  };
}

export async function publishIn(
  scope: Scope,
  doer: Doer,
  row: Locked,
  release: Release | null,
  discardSchedule: Release | null = null,
) {
  const { tx, workspaceId } = scope;
  checkDraftStatus(row);
  const draft = await loadDraft(scope, row);
  const workingSettings = draftSettings(row);
  const settings = release ? releaseSettings(release) : workingSettings;
  const content = release ?? draft.revision;
  const attachments = release?.attachments ?? draft.attachments;
  const { issues, membershipIds, now } = await inspect(
    scope,
    row,
    settings,
    content,
    attachments,
    null,
  );
  assertPublishable(issues);

  const publisherId = doer.actorId ?? release?.requestedById ?? row.createdById;
  const preserveDraft =
    release && !sameContent(draft.revision, draft.attachments, release);
  const currentRevisionId = draft.revision.id;
  let draftRevisionId: string | null = null;
  if (preserveDraft) {
    const kept = await tx.assignmentRevision.create({
      data: {
        workspaceId,
        assignmentId: row.id,
        number: 2,
        changeKind: "MINOR",
        ...copyContent(draft.revision),
        createdById: draft.revision.createdById,
      },
    });
    if (draft.attachments.length)
      await tx.assignmentAttachment.createMany({
        data: draft.attachments.map((attachment) => ({
          ...attachment,
          workspaceId,
          revisionId: kept.id,
        })),
      });
    draftRevisionId = kept.id;
    await writeRevision(scope, currentRevisionId, {
      ...copyContent(content),
      links: readLinks(content.links),
      quiz: readQuiz(content.quiz),
      maxScore: content.maxScore === null ? null : Number(content.maxScore),
      attachments: attachments.map(({ versionId, caption }) => ({
        versionId,
        caption: caption ?? "",
      })),
    });
  }
  await tx.assignmentRevision.update({
    where: { id: currentRevisionId },
    data: {
      ...copyContent(content),
      publishedAt: now,
      publishedById: publisherId,
    },
  });

  const updated = await tx.assignment.update({
    where: { id: row.id },
    data: {
      kind: settings.kind,
      scope: settings.scope,
      lessonId: settings.lessonId,
      dueAt: settings.dueAt,
      allowLate: settings.allowLate,
      allowedForms: settings.allowedForms,
      notifyOnPublish: settings.notifyOnPublish,
      status: "PUBLISHED",
      interactive: readQuiz(content.quiz) !== null,
      publishedAt: now,
      currentRevisionId,
      draftRevisionId,
      draftMembershipIds: [],
      scheduledPublishAt: null,
      scheduledById: null,
      publishFailedAt: null,
      publishFailureReasons: [],
      searchText: assignmentSearchText(row.code, content.title),
      version: { increment: 1 },
    },
    select: { version: true },
  });
  if (release) {
    const fields = configDifferences(workingSettings, release);
    await finishRelease(
      scope,
      release,
      "PUBLISHED",
      now,
      fields.length
        ? {
            recovery: {
              fields,
              settings: {
                ...workingSettings,
                dueAt: workingSettings.dueAt?.toISOString() ?? null,
              },
            },
          }
        : {},
    );
  }
  if (discardSchedule)
    await finishRelease(scope, discardSchedule, "CANCELLED", now, {
      reasons: ["PUBLISHED_DRAFT"],
    });

  const targets = membershipIds.map((membershipId) => ({
    id: createId(),
    workspaceId,
    assignmentId: row.id,
    membershipId,
    source:
      settings.scope === "INDIVIDUAL"
        ? ("INDIVIDUAL" as const)
        : ("PUBLISH" as const),
    assignedAt: now,
  }));
  if (targets.length)
    await tx.assignmentTarget.createMany({
      data: targets,
      skipDuplicates: true,
    });
  await recordM05(tx, {
    event: M05_EVENTS.assignmentPublished,
    actorId: doer.actorId,
    workspaceId,
    requestId: doer.requestId,
    targetType: "Assignment",
    targetId: row.id,
    after: {
      students: targets.length,
      releaseId: release?.id ?? null,
      cancelledReleaseId: discardSchedule?.id ?? null,
      dueAt: settings.dueAt?.toISOString() ?? null,
    },
    outbox: {
      dedupeKey: row.id,
      payload: {
        classId: row.classId,
        assignmentId: row.id,
        targetIds: targets.map(({ id }) => id),
        notify: settings.notifyOnPublish,
      },
    },
  });
  await signalAssignment(tx, row.id, "assignments_changed");
  return { id: row.id, version: updated.version, students: targets.length };
}

async function forDraft<T>(
  actor: M02Actor,
  assignmentId: string,
  input: { expectedVersion: number; draftToken?: string },
  work: (
    scope: Scope,
    row: Locked,
    pending: Release | null,
    doer: Doer,
  ) => Promise<T>,
) {
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async (scope) => {
      const row = await lockAssignment(scope, assignmentId);
      if (!(await workspaceIsActive(scope.tx, scope.workspaceId)))
        throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
      checkDraftStatus(row);
      assertExpected(row.version, input.expectedVersion);
      assertDraftToken(row, input.draftToken);
      return work(scope, row, await pendingRelease(scope, row.id), {
        actorId: actor.id,
        requestId: actor.requestId,
      });
    }),
  );
}

export function publishAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentPublishSchema.parse(rawInput);
  return forDraft(actor, assignmentId, input, (scope, row, pending, doer) => {
    assertReleaseId(pending, input.releaseId ?? null);
    if (
      (pending && (!input.source || !input.draftToken)) ||
      (!pending && input.source === "SCHEDULED")
    )
      throw m05Error("ASSIGNMENT_DRAFT_STALE", { reason: "SCHEDULE_REPLACED" });
    return input.source === "SCHEDULED"
      ? publishIn(scope, doer, row, pending)
      : publishIn(scope, doer, row, null, pending);
  });
}

export function scheduleAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentScheduleSchema.parse(rawInput);
  return forDraft(
    actor,
    assignmentId,
    input,
    async (scope, row, pending, doer) => {
      const { tx, workspaceId } = scope;
      assertReleaseId(pending, input.releaseId);
      const draft = await loadDraft(scope, row);
      const settings = draftSettings(row);
      const { issues, now } = await inspect(
        scope,
        row,
        settings,
        draft.revision,
        draft.attachments,
        input.publishAt,
      );
      assertPublishable(issues);

      if (pending) await finishRelease(scope, pending, "SUPERSEDED", now);
      const { id } = await tx.assignmentRelease.create({
        data: {
          ...settings,
          ...copyContent(draft.revision),
          workspaceId,
          assignmentId: row.id,
          publishAt: input.publishAt,
          nextAttemptAt: input.publishAt,
          requestedById: actor.id,
        },
        select: { id: true },
      });
      if (draft.attachments.length)
        await tx.assignmentReleaseAttachment.createMany({
          data: draft.attachments.map((attachment) => ({
            ...attachment,
            workspaceId,
            releaseId: id,
          })),
        });
      await tx.assignmentRelease.update({
        where: { id },
        data: { sealedAt: now },
      });
      const updated = await tx.assignment.update({
        where: { id: row.id },
        data: {
          version: { increment: 1 },
          scheduledPublishAt: null,
          scheduledById: null,
          publishFailedAt: null,
          publishFailureReasons: [],
        },
        select: { version: true },
      });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentScheduled,
        actorId: doer.actorId,
        workspaceId,
        requestId: doer.requestId,
        targetType: "Assignment",
        targetId: row.id,
        after: {
          releaseId: id,
          supersededReleaseId: pending?.id ?? null,
          publishAt: input.publishAt.toISOString(),
        },
      });
      await signalAssignment(tx, row.id, "assignments_changed", {
        teacherOnly: true,
      });
      return {
        ...updated,
        releaseId: id,
        scheduledPublishAt: input.publishAt,
        hasUnscheduledChanges: false,
      };
    },
  );
}

export function unscheduleAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentReleaseCommandSchema.parse(rawInput);
  return forDraft(
    actor,
    assignmentId,
    input,
    async (scope, row, pending, doer) => {
      assertClassOpen(row.classroom.status);
      assertReleaseId(pending, input.releaseId);
      if (!pending) return { version: row.version };
      await stopRelease(
        scope,
        { ...pending, classId: row.classId },
        doer,
        "CANCELLED",
        ["TEACHER_CANCELLED"],
        false,
      );
      return { version: row.version + 1 };
    },
  );
}

export const assignmentsWritable = (classStatus: string) =>
  classAllows("assignments", classStatus);
