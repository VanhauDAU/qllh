import { z } from "zod";
import {
  classAllows,
  startOfLocalDay,
  addLocalDays,
  formatGrade,
  M05_EVENTS,
  m05IdSchema,
  validateGrade,
  type M05Link,
} from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";
import { gradingCsv } from "../../../../domain/src/m05-grading";
import {
  dbNow,
  teacherTransaction,
  type TeacherScope,
} from "../shared/context";
import { m05Error, recordM05, readM05Settings } from "../shared";
import {
  loadClass,
  memberSelect,
  memberDto,
  revisionFiles,
} from "../assignments/common";
import { readTargets, type AssignmentTargetRow } from "../assignments/targets";

const filters = z.object({
  classId: m05IdSchema.optional(),
  assignmentId: m05IdSchema.optional(),
  studentId: m05IdSchema.optional(),
  lessonId: m05IdSchema.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
type Filters = z.infer<typeof filters>;
async function book(scope: TeacherScope, filter: Filters) {
  const { tx, workspaceId } = scope;
  const zone = filter.classId
    ? (await loadClass(scope, filter.classId)).timezone
    : "UTC";
  const assignments = await tx.assignment.findMany({
    where: {
      workspaceId,
      status: { not: "DRAFT" },
      ...(filter.classId ? { classId: filter.classId } : {}),
      ...(filter.lessonId ? { lessonId: filter.lessonId } : {}),
      ...(filter.assignmentId ? { id: filter.assignmentId } : {}),
      ...(filter.studentId
        ? { targets: { some: { membership: { studentId: filter.studentId } } } }
        : {}),
      publishedAt: {
        ...(filter.from ? { gte: startOfLocalDay(filter.from, zone) } : {}),
        ...(filter.to
          ? { lt: startOfLocalDay(addLocalDays(filter.to, 1), zone) }
          : {}),
      },
    },
    orderBy: [{ publishedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      code: true,
      classId: true,
      classroom: { select: { name: true, status: true } },
      currentRevision: {
        select: { title: true, gradeMode: true, maxScore: true },
      },
    },
  });
  const writable =
    (
      await tx.workspace.findFirst({
        where: { id: workspaceId },
        select: { status: true },
      })
    )?.status === "ACTIVE";
  const now = await dbNow(tx);
  return Promise.all(
    assignments.map(async (a) => ({
      id: a.id,
      classId: a.classId,
      className: a.classroom.name,
      canGrade: writable && classAllows("grading", a.classroom.status),
      title: a.currentRevision?.title || a.code,
      mode: a.currentRevision?.gradeMode ?? "FEEDBACK_ONLY",
      maxScore: a.currentRevision?.maxScore?.toString() ?? null,
      targets: (await readTargets(scope, a.id, now))
        .filter(
          (r) => !filter.studentId || r.student.studentId === filter.studentId,
        )
        .map((r) => ({
          ...r,
          submittedAt: r.submittedAt?.toISOString() ?? null,
        })),
    })),
  );
}
export function gradebook(actor: M01Actor, raw: unknown) {
  const filter = filters.parse(raw);
  return teacherTransaction(actor, { write: false }, (scope) =>
    book(scope, filter),
  );
}
export function statsOf(
  rows: Pick<
    AssignmentTargetRow,
    "revokedAt" | "attemptId" | "label" | "late" | "needsGrading"
  >[],
) {
  const active = rows.filter((r) => !r.revokedAt);
  const submitted = active.filter((r) => r.attemptId && r.label !== "RESUBMIT");
  return {
    assigned: active.length,
    submitted: submitted.length,
    missing: active.length - submitted.length,
    late: submitted.filter((r) => r.late).length,
    overdue: active.filter((r) => r.label === "OVERDUE").length,
    ungraded: submitted.filter((r) => r.needsGrading).length,
    returned: submitted.filter((r) => !r.needsGrading).length,
    resubmit: active.filter((r) => r.label === "RESUBMIT").length,
  };
}
export function assignmentStats(actor: M01Actor, id: string) {
  return teacherTransaction(actor, { write: false }, async (scope) => {
    const [a] = await book(scope, { assignmentId: id });
    if (!a) throw m05Error("ASSIGNMENT_NOT_FOUND");
    return statsOf(a.targets);
  });
}
export function exportBook(actor: M01Actor, raw: unknown) {
  const filter = filters.parse(raw);
  return teacherTransaction(actor, { write: false }, async (scope) => {
    const assignments = await book(scope, filter);
    if (filter.assignmentId && !assignments.length)
      throw m05Error("ASSIGNMENT_NOT_FOUND");
    const labels = {
      NOT_ASSIGNED: "Chưa giao",
      NOT_SUBMITTED: "Chưa nộp",
      OVERDUE: "Quá hạn",
      SUBMITTED: "Đã nộp — chưa chấm",
      SUBMITTED_LATE: "Nộp muộn",
      RESUBMIT: "Cần nộp lại",
      RETURNED: "Đã trả",
    };
    const label = (r: AssignmentTargetRow["grade"]) => {
      if (!r) return "";
      const g = formatGrade(r);
      return g.kind === "SCORE"
        ? g.text
        : { COMMENTED: "Đã nhận xét", PASSED: "Đạt", FAILED: "Chưa đạt" }[
            g.kind
          ];
    };
    const members = new Map(
      assignments.flatMap((a) =>
        a.targets.map((t) => [t.student.membershipId, t.student] as const),
      ),
    );
    const rows = filter.assignmentId
      ? [
          [
            "Mã học viên",
            "Học viên",
            "Trạng thái",
            "Thời điểm nộp",
            "Muộn",
            "Kết quả",
          ],
          ...assignments[0]!.targets.map((t) => [
            t.student.studentCode,
            t.student.name,
            labels[t.label],
            t.submittedAt ?? "",
            t.late ? "Có" : "",
            label(t.grade),
          ]),
        ]
      : [
          ["Mã học viên", "Học viên", ...assignments.map((a) => a.title)],
          ...Array.from(members.values(), (m) => [
            m.studentCode,
            m.name,
            ...assignments.map((a) => {
              const target = a.targets.find(
                (t) => t.student.membershipId === m.membershipId,
              );
              return target
                ? label(target.grade) || labels[target.label]
                : labels.NOT_ASSIGNED;
            }),
          ]),
        ];
    await recordM05(scope.tx, {
      actorId: actor.id,
      requestId: actor.requestId,
      workspaceId: scope.workspaceId,
      event: M05_EVENTS.exported,
      targetId: filter.assignmentId ?? filter.classId!,
      targetType: filter.assignmentId ? "Assignment" : "Classroom",
    });
    return gradingCsv(rows);
  });
}

const assetSelect = {
  id: true,
  originalName: true,
  extension: true,
  formatGroup: true,
  status: true,
} as const;
export function readAttempt(actor: M01Actor, id: string) {
  return teacherTransaction(actor, { write: false }, async (scope) => {
    const { tx, workspaceId } = scope;
    const attempt = await tx.submissionAttempt.findFirst({
      where: { workspaceId, id, state: { not: "DRAFT" } },
      select: {
        id: true,
        number: true,
        text: true,
        links: true,
        late: true,
        revision: {
          select: {
            id: true,
            title: true,
            body: true,
            gradeMode: true,
            maxScore: true,
            links: true,
          },
        },
        privateNote: { select: { body: true, version: true } },
        files: {
          orderBy: { position: "asc" },
          select: { asset: { select: assetSelect } },
        },
        grades: {
          orderBy: { number: "desc" },
          select: {
            id: true,
            state: true,
            number: true,
            version: true,
            score: true,
            passed: true,
            feedback: true,
            changeReason: true,
            attachments: {
              orderBy: { position: "asc" },
              select: { asset: { select: assetSelect } },
            },
            disputes: {
              where: { status: "PENDING" },
              select: { id: true, body: true },
            },
          },
        },
        submission: {
          select: {
            currentAttemptId: true,
            attempts: {
              where: { state: { not: "DRAFT" } },
              orderBy: { number: "desc" },
              select: { id: true, number: true },
            },
            target: {
              select: {
                assignmentId: true,
                membership: { select: memberSelect },
                assignment: {
                  select: {
                    classroom: { select: { status: true, name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!attempt) throw m05Error("SUBMISSION_NOT_FOUND");
    const target = attempt.submission.target;
    const targets = await readTargets(
      scope,
      target.assignmentId,
      await dbNow(tx),
    );
    const order = targets.flatMap((t) => (t.attemptId ? [t.attemptId] : []));
    return {
      id,
      number: attempt.number,
      title: attempt.revision.title,
      className: target.assignment.classroom.name,
      assignmentId: target.assignmentId,
      student: memberDto(target.membership),
      text: attempt.text,
      links: attempt.links as M05Link[],
      prompt: attempt.revision.body,
      promptFiles: await revisionFiles(scope, attempt.revision.id),
      limits: await readM05Settings(tx, [
        "grading.feedback_max_chars",
        "grading.attachment_max_files",
      ]),
      promptLinks: attempt.revision.links as M05Link[],
      mode: attempt.revision.gradeMode,
      maxScore: attempt.revision.maxScore?.toString() ?? null,
      late: attempt.late,
      files: attempt.files.map((f) => f.asset),
      attempts: attempt.submission.attempts,
      order,
      remaining: targets
        .filter((t) => t.needsGrading || t.hasGradeDraft || t.disputePending)
        .flatMap((t) =>
          t.attemptId
            ? [
                {
                  id: t.attemptId,
                  ungraded: t.needsGrading,
                  drafts: t.hasGradeDraft,
                  disputes: t.disputePending,
                },
              ]
            : [],
        ),
      canWrite:
        classAllows("grading", target.assignment.classroom.status) &&
        (
          await tx.workspace.findUnique({
            where: { id: workspaceId },
            select: { status: true },
          })
        )?.status === "ACTIVE",
      current: attempt.submission.currentAttemptId === id,
      note: attempt.privateNote,
      grades: attempt.grades.map(({ attachments, ...g }) => ({
        ...g,
        score: g.score?.toString() ?? null,
        files: attachments.map((f) => f.asset),
      })),
    };
  });
}
export function reviewList(actor: M01Actor, raw: unknown) {
  const filter = z
    .object({
      classId: m05IdSchema.optional(),
      status: z
        .enum(["PENDING", "KEPT", "CORRECTED", "WITHDRAWN"])
        .default("PENDING"),
    })
    .parse(raw);
  return teacherTransaction(actor, { write: false }, ({ tx, workspaceId }) =>
    tx.gradeDispute.findMany({
      where: {
        workspaceId,
        status: filter.status,
        gradeRevision: {
          attempt: {
            submission: { target: { assignment: { classId: filter.classId } } },
          },
        },
      },
      select: {
        id: true,
        body: true,
        status: true,
        gradeRevision: { select: { attemptId: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  );
}
export function gradingQueue(actor: M01Actor) {
  return teacherTransaction(actor, { write: false }, async (scope) => {
    const { tx, workspaceId } = scope;
    const pending = await tx.assignment.findMany({
      where: {
        workspaceId,
        targets: {
          some: {
            submission: { attempts: { some: { state: { not: "DRAFT" } } } },
          },
        },
      },
      select: {
        id: true,
        classId: true,
        classroom: { select: { name: true } },
        currentRevision: { select: { title: true } },
      },
      orderBy: { publishedAt: "desc" },
    });
    const now = await dbNow(tx);
    const groups = await Promise.all(
      pending.map(async (a) => {
        const targets = await readTargets(scope, a.id, now);
        const drafts = await tx.gradeRevision.findMany({
          where: {
            workspaceId,
            state: "DRAFT",
            attempt: { submission: { target: { assignmentId: a.id } } },
          },
          select: {
            id: true,
            attemptId: true,
            version: true,
            number: true,
            mode: true,
            maxScore: true,
            score: true,
            passed: true,
            feedback: true,
            attachments: { select: { asset: { select: { status: true } } } },
          },
        });
        const disputes = await tx.gradeDispute.findMany({
          where: {
            workspaceId,
            status: "PENDING",
            gradeRevision: {
              attempt: { submission: { target: { assignmentId: a.id } } },
            },
          },
          select: { gradeRevision: { select: { attemptId: true } } },
        });
        return {
          id: a.id,
          title: a.currentRevision?.title ?? "",
          classId: a.classId,
          className: a.classroom.name,
          stats: statsOf(targets),
          disputes: disputes.map((d) => d.gradeRevision.attemptId),
          ungraded: targets
            .filter((t) => t.needsGrading && t.attemptId)
            .map((t) => t.attemptId!),
          drafts: drafts.map((d) => ({
            id: d.id,
            attemptId: d.attemptId,
            version: d.version,
            name:
              targets.find((t) => t.attemptId === d.attemptId)?.student.name ??
              "",
            reason:
              d.number > 1
                ? "CHANGE_REASON_REQUIRED"
                : !targets.some((t) => t.attemptId === d.attemptId)
                  ? "GRADE_DRAFT_STALE"
                  : (validateGrade(d, d)?.code ??
                    (d.attachments.some((f) => f.asset.status !== "READY")
                      ? "OBJECT_NOT_READY"
                      : null)),
          })),
        };
      }),
    );
    return groups
      .filter((g) => g.disputes.length || g.ungraded.length || g.drafts.length)
      .sort((a, b) => b.disputes.length - a.disputes.length);
  });
}
