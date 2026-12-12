import { signalSync } from "../../m04/shared/live-sync";
import {
  DomainError,
  M05_EVENTS,
  validGradeConfig,
  validateGrade,
} from "@qllh/domain";
import { z } from "zod";
import { finalDraft, gradeReturn } from "../../../../domain/src/m05-grading";
import { withIdempotency } from "../../m01/idempotency";
import type { M01Actor } from "../../m01/shared";
import type { TeacherScope } from "../../m04/shared";
import { teacherTransaction, dbNow } from "../shared/context";
import { m05Error, recordM05, readM05Settings, withM05Errors } from "../shared";
import { lockClassShared } from "../assignments/common";
import { assertGrading } from "./grades";
export function readFinal(actor: M01Actor, id: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const member = await tx.membership.findFirst({
        where: { workspaceId, id },
        select: { id: true },
      });
      if (!member)
        throw new DomainError("MEMBERSHIP_NOT_FOUND", undefined, 404);
      return tx.finalEvaluation.findMany({
        where: { workspaceId, membershipId: id },
        orderBy: { number: "desc" },
        select: {
          id: true,
          version: true,
          number: true,
          state: true,
          score: true,
          maxScore: true,
          passed: true,
          comment: true,
          changeReason: true,
          returnedAt: true,
        },
      });
    },
  );
}
/**
 * Lưu nháp hoặc trả đánh giá tổng kết. Trả kèm `Idempotency-Key`: mất phản hồi
 * rồi gửi lại thì nhận đúng kết quả cũ, không báo lệch phiên bản và không sinh
 * bản sửa ngoài ý muốn (Audit 06, M05R-05).
 */
export function writeFinal(
  actor: M01Actor,
  id: string,
  raw: unknown,
  publish: boolean,
  key?: string,
) {
  const write = (scope: TeacherScope) =>
    writeLocked(scope, actor, id, raw, publish);
  if (!publish)
    return withM05Errors(() =>
      teacherTransaction(actor, { write: true }, write),
    );
  return withIdempotency(
    {
      actorId: actor.id,
      operation: M05_EVENTS.finalEvaluationReturned + "." + id,
      key,
      payload: finalReturn.parse(raw),
    },
    (guard) =>
      withM05Errors(() =>
        teacherTransaction(actor, { write: true }, (scope) =>
          guard(scope.tx, () => write(scope)),
        ),
      ),
  );
}
const finalReturn = gradeReturn.extend({ id: z.string() });
async function writeLocked(
  scope: TeacherScope,
  actor: M01Actor,
  id: string,
  raw: unknown,
  publish: boolean,
) {
  const { tx, workspaceId } = scope;
  const member = await tx.membership.findFirst({
    where: { workspaceId, id },
    select: { classId: true, student: { select: { userId: true } } },
  });
  if (!member) throw new DomainError("MEMBERSHIP_NOT_FOUND", undefined, 404);
  assertGrading((await lockClassShared(scope, member.classId)).status);
  await tx.$queryRaw`SELECT 1 FROM "Membership" WHERE "workspaceId"=${workspaceId} AND id=${id} FOR UPDATE`;
  const last = await tx.finalEvaluation.findFirst({
    where: { workspaceId, membershipId: id },
    orderBy: { number: "desc" },
  });
  if (!publish) {
    const { id: base, expectedVersion, ...fields } = finalDraft.parse(raw);
    if ((last?.id ?? null) !== base || (last?.version ?? 0) !== expectedVersion)
      throw m05Error("GRADE_DRAFT_STALE");
    if (fields.score !== null || fields.maxScore !== null) {
      const limit = (await readM05Settings(tx, ["grading.max_score_limit"]))[
        "grading.max_score_limit"
      ];
      const config = {
        mode: "NUMERIC",
        maxScore: fields.maxScore,
      } as const;
      if (
        !validGradeConfig(config, limit) ||
        validateGrade(config, { score: fields.score }, { complete: true })
      )
        throw m05Error("SCORE_OUT_OF_RANGE");
    }
    const draft =
      last?.state === "DRAFT"
        ? await tx.finalEvaluation.update({
            where: { id: last.id },
            data: { ...fields, version: { increment: 1 } },
          })
        : await tx.finalEvaluation.create({
            data: {
              ...fields,
              graderId: actor.id,
              workspaceId,
              membershipId: id,
              number: (last?.number ?? 0) + 1,
              version: 1,
            },
          });
    return { id: draft.id, version: draft.version };
  }
  const input = finalReturn.parse(raw);
  if (
    last?.state !== "DRAFT" ||
    last.id !== input.id ||
    last.version !== input.expectedVersion
  )
    throw m05Error("GRADE_DRAFT_STALE");
  if (!last.comment.trim() && last.score === null && last.passed === null)
    throw m05Error("GRADE_INCOMPLETE");
  if (last.number > 1 && !input.changeReason)
    throw m05Error("CHANGE_REASON_REQUIRED");
  await tx.finalEvaluation.update({
    where: { id: last.id },
    data: {
      state: "RETURNED",
      returnedAt: await dbNow(tx),
      changeReason: input.changeReason ?? null,
      version: { increment: 1 },
    },
  });
  await signalSync(tx, "grading_changed", id, [
    actor.id,
    ...(member.student.userId ? [member.student.userId] : []),
  ]);
  await recordM05(tx, {
    workspaceId,
    actorId: actor.id,
    requestId: actor.requestId,
    event: M05_EVENTS.finalEvaluationReturned,
    targetType: "FinalEvaluation",
    targetId: last.id,
    outbox: {
      dedupeKey: last.id,
      payload: {
        classId: member.classId,
        membershipId: id,
        finalEvaluationId: last.id,
      },
    },
  });
  return { id: last.id, version: last.version + 1 };
}
