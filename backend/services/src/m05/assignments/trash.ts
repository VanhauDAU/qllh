import {
  assignmentTrashSchema,
  assignmentVersionSchema,
  classAllows,
  DomainError,
  M05_EVENTS,
} from "@qllh/domain";
import type { M02Actor } from "../../m02/shared";
import { dbNow, lockAssignment, teacherTransaction } from "../shared/context";
import { m05Error, withM05Errors } from "../shared/errors";
import { recordM05 } from "../shared/events";
import { signalAssignment } from "../shared/signals";
import { assertDraftToken, assertExpected } from "./common";
import { assertReleaseId, pendingRelease, stopRelease } from "./release-store";

const PAGE_SIZE = 50;

export function listAssignmentTrash(actor: M02Actor, page: number) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const [rows, workspace] = await Promise.all([
        tx.assignment.findMany({
          where: { workspaceId, trashedAt: { not: null } },
          orderBy: [{ trashedAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * PAGE_SIZE,
          take: PAGE_SIZE + 1,
          select: {
            id: true,
            code: true,
            version: true,
            trashedAt: true,
            classroom: { select: { name: true, timezone: true } },
            currentRevision: { select: { title: true } },
            draftRevision: { select: { title: true } },
          },
        }),
        tx.workspace.findUniqueOrThrow({
          where: { id: workspaceId },
          select: { status: true },
        }),
      ]);
      return {
        writable: workspace.status === "ACTIVE",
        hasMore: rows.length > PAGE_SIZE,
        items: rows
          .slice(0, PAGE_SIZE)
          .map(({ currentRevision, draftRevision, classroom, ...row }) => ({
            ...row,
            trashedAt: row.trashedAt!.toISOString(),
            title: currentRevision?.title || draftRevision?.title || row.code,
            className: classroom.name,
            timeZone: classroom.timezone,
          })),
      };
    },
  );
}

export async function trashAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentTrashSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await lockAssignment(scope, assignmentId);
      if (!classAllows("assignmentTrash", row.classroom.status))
        throw new DomainError("CLASS_STATE_INVALID", undefined, 409, {
          classStatus: row.classroom.status,
        });
      assertExpected(row.version, input.expectedVersion);
      if (row.status === "DRAFT") assertDraftToken(row, input.draftToken);

      const pending = await pendingRelease(scope, row.id);
      assertReleaseId(pending, input.releaseId ?? null);
      if (pending && !input.draftToken)
        throw m05Error("ASSIGNMENT_DRAFT_STALE");
      if (pending) {
        await stopRelease(
          scope,
          { ...pending, classId: row.classId },
          { actorId: actor.id, requestId: actor.requestId },
          "CANCELLED",
          ["ASSIGNMENT_TRASHED"],
          false,
        );
      } else {
        await signalAssignment(tx, row.id, "assignments_changed", {
          teacherOnly: row.status === "DRAFT",
        });
        if (row.status !== "DRAFT")
          await signalAssignment(tx, row.id, "grading_changed");
      }
      await tx.assignment.update({
        where: { id: row.id },
        data: {
          trashedAt: await dbNow(tx),
          scheduledPublishAt: null,
          scheduledById: null,
          version: { increment: 1 },
        },
      });
      await recordM05(tx, {
        event: M05_EVENTS.assignmentTrashed,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        before: { classId: row.classId, code: row.code, status: row.status },
      });
      return { id: row.id, classId: row.classId };
    }),
  );
}

export async function deleteAssignment(
  actor: M02Actor,
  assignmentId: string,
  rawInput: unknown,
) {
  const input = assignmentVersionSchema.parse(rawInput);
  return withM05Errors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const row = await lockAssignment({ tx, workspaceId }, assignmentId, {
        includeTrash: true,
      });
      if (!row.trashedAt) throw m05Error("ASSIGNMENT_NOT_FOUND");
      assertExpected(row.version, input.expectedVersion);
      const [purge] = await tx.$queryRaw<{ deleted: boolean }[]>`
        SELECT m05_purge_assignment(${row.id}) AS deleted`;
      if (!purge?.deleted) throw m05Error("ASSIGNMENT_NOT_FOUND");
      await recordM05(tx, {
        event: M05_EVENTS.assignmentDeleted,
        actorId: actor.id,
        workspaceId,
        requestId: actor.requestId,
        targetType: "Assignment",
        targetId: row.id,
        before: { classId: row.classId, code: row.code, status: row.status },
      });
      return { id: row.id, classId: row.classId };
    }),
  );
}
