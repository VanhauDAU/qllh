import { DomainError, M05_EVENTS, m05IdSchema } from "@qllh/domain";
import { z } from "zod";
import { loadMemberState } from "../../m03/shared/context";
import type { M01Actor } from "../../m01/shared";
import { memberReview } from "../../../../domain/src/m05-grading";
import {
  studentReadTransaction,
  memberTransaction,
  dbNow,
} from "../shared/context";
import {
  memberResults,
  memberFinalEvaluations,
  memberAssignments,
  readM05Settings,
  recordM05,
  signalAssignment,
  openMemberDispute,
  withdrawMemberDispute,
  withM05Errors,
  m05Error,
} from "../shared";
export function readResults(actor: M01Actor, raw: unknown) {
  const { membershipId = null, assignmentId = null } = z
    .object({
      membershipId: m05IdSchema.optional(),
      assignmentId: m05IdSchema.optional(),
    })
    .parse(raw);
  return studentReadTransaction(actor, async (tx) => {
    const [assignments, results, finals, settings, now] = await Promise.all([
      memberAssignments(tx, membershipId),
      memberResults(tx, membershipId, assignmentId),
      memberFinalEvaluations(tx, membershipId),
      readM05Settings(tx, ["grading.dispute_window_days"]),
      dbNow(tx),
    ]);
    if (
      assignmentId &&
      !assignments.some((a) => a.assignmentId === assignmentId)
    )
      throw m05Error("ASSIGNMENT_NOT_FOUND");
    const missingClasses = assignmentId
      ? []
      : finals
          .filter(
            (f) => !assignments.some((a) => a.membershipId === f.membershipId),
          )
          .map((f) => f.membershipId);
    const memberships = missingClasses.length
      ? await tx.membership.findMany({
          where: { id: { in: missingClasses }, student: { userId: actor.id } },
          select: { id: true, classroom: { select: { name: true } } },
        })
      : [];
    return {
      now: now.toISOString(),
      results: results.map((r) => {
        const row = assignments.find((a) => a.targetId === r.targetId)!;
        const days = settings["grading.dispute_window_days"];
        return {
          gradeId: r.gradeId,
          assignmentId: r.assignmentId,
          membershipId: r.membershipId,
          title: row.title,
          className: row.className,
          attemptNumber: r.attemptNumber,
          number: r.number,
          isOfficial: r.isOfficial,
          mode: r.mode,
          score: r.score?.toString() ?? null,
          maxScore: r.maxScore?.toString() ?? null,
          passed: r.passed,
          feedback: r.feedback,
          changeReason: r.changeReason,
          returnedAt: r.returnedAt.toISOString(),
          files: r.files,
          disputes: r.disputes,
          reviewUntil: days
            ? new Date(r.returnedAt.getTime() + days * 86400000).toISOString()
            : null,
        };
      }),
      finals: assignmentId
        ? []
        : finals.map((f) => ({
            membershipId: f.membershipId,
            className:
              assignments.find((a) => a.membershipId === f.membershipId)
                ?.className ??
              memberships.find((m) => m.id === f.membershipId)?.classroom
                .name ??
              "",
            number: f.number,
            score: f.score?.toString() ?? null,
            maxScore: f.maxScore?.toString() ?? null,
            passed: f.passed,
            comment: f.comment,
            changeReason: f.changeReason,
            returnedAt: f.returnedAt.toISOString(),
          })),
    };
  });
}
export function changeMemberReview(
  actor: M01Actor,
  id: string,
  raw: unknown,
  withdraw: boolean,
) {
  const input = memberReview.parse(raw);
  const body = withdraw
    ? ""
    : z.string().trim().min(1).max(2000).parse(input.body);
  return withM05Errors(() =>
    memberTransaction(actor, input.membershipId, async (scope) => {
      const { tx, workspaceId } = scope;
      if ((await loadMemberState(scope)).workspaceStatus !== "ACTIVE")
        throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
      const grades = await memberResults(
        tx,
        input.membershipId,
        input.assignmentId,
      );
      const grade = grades.find((g) =>
        withdraw ? g.disputes.some((d) => d.id === id) : g.gradeId === id,
      );
      if (!grade)
        throw m05Error(withdraw ? "DISPUTE_NOT_FOUND" : "GRADE_NOT_FOUND");
      const disputeId = withdraw
        ? id
        : await openMemberDispute(tx, { gradeRevisionId: id, body });
      if (withdraw) await withdrawMemberDispute(tx, id);
      const row = (await memberAssignments(tx, input.membershipId)).find(
        (a) => a.targetId === grade.targetId,
      );
      if (!row) throw m05Error("ASSIGNMENT_NOT_FOUND");
      const payload = {
        classId: row.classId,
        assignmentId: grade.assignmentId,
        targetId: grade.targetId,
        // Giáo viên mở đúng lần nộp bị đề nghị, kể cả khi đã có lần nộp mới hơn.
        attemptId: grade.attemptId,
        gradeRevisionId: grade.gradeId,
        disputeId,
      };
      await recordM05(tx, {
        event: withdraw
          ? M05_EVENTS.disputeWithdrawn
          : M05_EVENTS.disputeOpened,
        actorId: actor.id,
        requestId: actor.requestId,
        workspaceId,
        targetId: disputeId,
        targetType: "GradeDispute",
        ...(!withdraw ? { outbox: { dedupeKey: disputeId, payload } } : {}),
      });
      await signalAssignment(tx, grade.assignmentId, "grading_changed");
      return { id: disputeId };
    }),
  );
}
