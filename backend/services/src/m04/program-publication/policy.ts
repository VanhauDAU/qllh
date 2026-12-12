/**
 * Cách công bố mặc định của lớp (D08): chỉ là lựa chọn mở sẵn trong hộp công
 * bố. Đổi mặc định không sửa lịch đã hẹn, không công bố gì, không đổi giáo án.
 */
import {
  classAllows,
  DomainError,
  M04_EVENTS,
  programPolicySchema,
  type ProgramPolicyMode,
} from "@qllh/domain";
import { z } from "zod";
import { writeAudit } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import { lockClass } from "../../m03/schedule/common";
import { m04Error, signalTeacher, teacherTransaction } from "../shared";
import type { Tx } from "./store";

const idSchema = z.string().min(1).max(40);

export type ProgramPolicyDto = {
  defaultMode: ProgramPolicyMode;
  defaultOffsetMinutes: number | null;
  version: number;
};

export async function readProgramPolicy(
  tx: Tx,
  workspaceId: string,
  classId: string,
): Promise<ProgramPolicyDto> {
  const row = await tx.classProgramPolicy.findFirst({
    where: { workspaceId, classId },
    select: { defaultMode: true, defaultOffsetMinutes: true, version: true },
  });
  return (
    row ?? { defaultMode: "MANUAL", defaultOffsetMinutes: null, version: 0 }
  );
}

export async function updateProgramPolicy(
  actor: M02Actor,
  classId: string,
  raw: unknown,
) {
  const parsed = programPolicySchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("PROGRAM_BATCH_INVALID", {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  const { expectedVersion, ...data } = parsed.data;
  const id = idSchema.parse(classId);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    lockClass(tx, workspaceId, [id], async (lock) => {
      if (lock.workspace.status !== "ACTIVE")
        throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
      const status = lock.classes.get(id)!.status;
      if (!classAllows("program", status))
        throw m04Error("PROGRAM_NOT_PUBLISHABLE", { classStatus: status });
      const before = await readProgramPolicy(tx, workspaceId, id);
      if (before.version !== expectedVersion)
        throw m04Error("PROGRAM_POLICY_STALE", { current: before.version });
      if (
        before.defaultMode === data.defaultMode &&
        before.defaultOffsetMinutes === data.defaultOffsetMinutes
      )
        return before;
      const row = await tx.classProgramPolicy.upsert({
        where: { workspaceId_classId: { workspaceId, classId: id } },
        create: {
          workspaceId,
          classId: id,
          updatedById: actor.id,
          version: 1,
          ...data,
        },
        update: { ...data, updatedById: actor.id, version: { increment: 1 } },
        select: {
          defaultMode: true,
          defaultOffsetMinutes: true,
          version: true,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.programPolicyUpdated,
        targetType: "ClassProgramPolicy",
        targetId: id,
        workspaceId,
        before,
        after: row,
        requestId: actor.requestId,
      });
      await signalTeacher(tx, "program_draft_changed", workspaceId, id);
      return row;
    }),
  );
}
