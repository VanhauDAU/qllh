import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@qllh/database";
import { M05_EVENTS } from "@qllh/domain";
import { dbNow } from "../shared/context";
import { m05Error } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import { readLinks, readQuiz, type Doer, type Scope } from "./common";

export const pendingSchedule = { status: "PENDING" } as const;
export const scheduledAssignments = { releases: { some: pendingSchedule } };

const attachments = {
  orderBy: [{ position: "asc" }, { id: "asc" }],
  select: { versionId: true, position: true, caption: true },
} satisfies Prisma.AssignmentRelease$attachmentsArgs;

export function pendingRelease(
  { tx, workspaceId }: Scope,
  assignmentId: string,
) {
  return tx.assignmentRelease.findFirst({
    where: { workspaceId, assignmentId, ...pendingSchedule },
    include: { attachments },
  });
}

export type Release = NonNullable<Awaited<ReturnType<typeof pendingRelease>>>;
export type AssignmentSettings = Pick<
  Release,
  | "kind"
  | "scope"
  | "membershipIds"
  | "lessonId"
  | "dueAt"
  | "allowLate"
  | "allowedForms"
  | "notifyOnPublish"
>;

export function releaseSettings(
  settings: AssignmentSettings,
): AssignmentSettings {
  return {
    kind: settings.kind,
    scope: settings.scope,
    membershipIds: settings.scope === "CLASS" ? [] : settings.membershipIds,
    lessonId: settings.lessonId,
    dueAt: settings.dueAt,
    allowLate: settings.allowLate,
    allowedForms: settings.allowedForms,
    notifyOnPublish: settings.notifyOnPublish,
  };
}

export type ReleaseAttachment = Release["attachments"][number];
type ReleaseContent = Pick<
  Release,
  "title" | "body" | "links" | "gradeMode" | "maxScore" | "quiz"
>;

export function sameContent(
  draft: ReleaseContent,
  files: readonly ReleaseAttachment[],
  release: Release,
) {
  const fields = (
    content: ReleaseContent,
    attachments: readonly ReleaseAttachment[],
  ) => ({
    title: content.title.trim(),
    body: content.body,
    links: readLinks(content.links),
    quiz: content.quiz,
    gradeMode: content.gradeMode,
    maxScore: content.maxScore?.toString() ?? null,
    attachments: attachments.map(({ versionId, caption }) => [
      versionId,
      caption ?? "",
    ]),
  });
  return isDeepStrictEqual(
    fields(draft, files),
    fields(release, release.attachments),
  );
}

export function configDifferences(draft: AssignmentSettings, release: Release) {
  const settings = releaseSettings(draft);
  const scheduled = releaseSettings(release);
  return (Object.keys(settings) as (keyof AssignmentSettings)[]).filter(
    (key) => {
      if (key === "allowedForms" || key === "membershipIds")
        return !isDeepStrictEqual(
          [...settings[key]].sort(),
          [...scheduled[key]].sort(),
        );
      return !isDeepStrictEqual(settings[key], scheduled[key]);
    },
  );
}

export function assertReleaseId(
  release: Release | null,
  expected: string | null,
) {
  if ((release?.id ?? null) !== expected)
    throw m05Error("ASSIGNMENT_DRAFT_STALE", { reason: "SCHEDULE_REPLACED" });
}

export function finishRelease(
  { tx }: Scope,
  release: Pick<Release, "id">,
  status: "PUBLISHED" | "CANCELLED" | "SUPERSEDED" | "FAILED",
  now: Date,
  data: Pick<Prisma.AssignmentReleaseUpdateInput, "reasons" | "recovery"> = {},
) {
  return tx.assignmentRelease.update({
    where: { id: release.id, ...pendingSchedule },
    data: { status, finishedAt: now, ...data },
  });
}

export async function stopRelease(
  scope: Scope,
  release: Pick<Release, "id" | "publishAt" | "assignmentId"> & {
    classId: string;
  },
  doer: Doer,
  status: "CANCELLED" | "FAILED",
  reasons: string[],
  notify: boolean,
) {
  const { tx, workspaceId } = scope;
  const now = await dbNow(tx);
  await finishRelease(scope, release, status, now, { reasons });
  await tx.assignment.update({
    where: { id: release.assignmentId },
    data: {
      version: { increment: 1 },
      ...(notify
        ? { publishFailedAt: now, publishFailureReasons: reasons }
        : {}),
    },
  });
  await recordM05(tx, {
    event: notify
      ? M05_EVENTS.assignmentPublishFailed
      : M05_EVENTS.assignmentUnscheduled,
    actorId: doer.actorId,
    workspaceId,
    requestId: doer.requestId,
    targetType: "Assignment",
    targetId: release.assignmentId,
    before: { publishAt: release.publishAt.toISOString() },
    after: { releaseId: release.id, status, reasons },
    ...(notify
      ? {
          outbox: {
            dedupeKey: release.id,
            payload: {
              classId: release.classId,
              assignmentId: release.assignmentId,
              releaseId: release.id,
              reasons,
            },
          },
        }
      : {}),
  });
  await signalAssignment(tx, release.assignmentId, "assignments_changed", {
    teacherOnly: true,
  });
}

export function releaseAttachments(
  { tx, workspaceId }: Scope,
  revisionId: string,
) {
  return tx.assignmentAttachment.findMany({
    where: { workspaceId, revisionId },
    ...attachments,
  });
}

export function draftSettings(
  row: Omit<AssignmentSettings, "membershipIds"> & {
    draftMembershipIds: string[];
  },
) {
  return releaseSettings({ ...row, membershipIds: row.draftMembershipIds });
}

export function releasePreview(release: Release) {
  return {
    id: release.id,
    publishAt: release.publishAt,
    settings: releaseSettings(release),
    content: {
      title: release.title,
      body: release.body,
      links: readLinks(release.links),
      quiz: readQuiz(release.quiz),
      gradeMode: release.gradeMode,
      maxScore: release.maxScore === null ? null : Number(release.maxScore),
    },
    attachments: release.attachments.map(({ versionId, caption }) => ({
      versionId,
      caption,
    })),
  };
}
