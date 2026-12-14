import { readQuiz } from "../assignments/common";
import { quizAnswersSchema, quizMarksSchema } from "@qllh/domain";
import { Prisma } from "@qllh/database";
import { z } from "zod";
import {
  classAllows,
  effectiveDue,
  officialGrade,
  submissionLabel,
  startOfLocalDay,
  addLocalDays,
  formatGrade,
  M05_EVENTS,
  m05IdSchema,
  validateGrade,
  type M05Link,
  type GradedAttempt,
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
import type { AssignmentTargetRow } from "../assignments/targets";

type GradingTargetRow = Pick<
  AssignmentTargetRow,
  | "id"
  | "source"
  | "assignedAt"
  | "revokedAt"
  | "individualDueAt"
  | "attemptId"
  | "submittedAt"
  | "late"
  | "hasGradeDraft"
  | "disputePending"
> & {
  assignmentId: string;
  membership: Parameters<typeof memberDto>[0];
  assignmentStatus: Parameters<
    typeof submissionLabel
  >[0]["assignment"]["status"];
  assignmentDueAt: Date | null;
  assignmentAllowLate: boolean;
  quizResult: "FIRST" | "LAST" | "HIGHEST" | null;
  resubmitId: string | null;
  resubmitDueAt: Date | null;
  returned: boolean;
};

type OfficialCandidate = NonNullable<AssignmentTargetRow["grade"]> & {
  state: string;
  number: number;
};

function groupById<T>(rows: readonly T[], idOf: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = idOf(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

function gradingTarget(
  row: GradingTargetRow,
  now: Date,
  candidates: GradedAttempt<OfficialCandidate>[],
): AssignmentTargetRow {
  const assignment = {
    status: row.assignmentStatus,
    dueAt: row.assignmentDueAt,
    allowLate: row.assignmentAllowLate,
  };
  const openResubmit = row.resubmitId
    ? { id: row.resubmitId, dueAt: row.resubmitDueAt }
    : null;
  const submittedInTurn = Boolean(row.attemptId && !openResubmit);
  const official = officialGrade(candidates, row.quizResult ?? undefined);
  return {
    id: row.id,
    student: memberDto(row.membership),
    source: row.source,
    assignedAt: row.assignedAt,
    revokedAt: row.revokedAt,
    individualDueAt: row.individualDueAt,
    dueAt: effectiveDue(row, assignment, openResubmit),
    label: submissionLabel(
      {
        assignment,
        target: row,
        openResubmit,
        submittedInTurn,
        late: row.late,
        returned: row.returned,
      },
      now,
    ),
    attemptId: row.attemptId,
    submittedAt: row.submittedAt,
    late: row.late,
    needsGrading: submittedInTurn && !row.returned,
    hasGradeDraft: row.hasGradeDraft,
    disputePending: row.disputePending,
    grade: official
      ? {
          mode: official.mode,
          score: official.score,
          maxScore: official.maxScore,
          passed: official.passed,
        }
      : null,
  };
}

const targetSubmissionFrom = Prisma.sql`
    FROM "AssignmentTarget" t
    JOIN "Membership" m ON m."workspaceId" = t."workspaceId" AND m.id = t."membershipId"
    LEFT JOIN "Submission" s ON s."workspaceId" = t."workspaceId" AND s."targetId" = t.id`;

const targetMemberJoin = Prisma.sql`
  JOIN "WorkspaceStudent" st ON st."workspaceId" = m."workspaceId" AND st.id = m."studentId"
  LEFT JOIN "User" u ON u.id = st."userId"`;

const targetCurrentJoin = Prisma.sql`
  LEFT JOIN "SubmissionAttempt" current ON current."workspaceId" = s."workspaceId"
    AND current.id = s."currentAttemptId" AND current.state <> 'DRAFT'
  LEFT JOIN "ResubmitRequest" r ON r."workspaceId" = t."workspaceId" AND r."targetId" = t.id AND r.status = 'OPEN'`;

const targetMember = Prisma.sql`
  jsonb_build_object('id', m.id, 'alias', m.alias, 'status', m.status, 'student',
          jsonb_build_object('id', st.id, 'code', st.code, 'user',
            CASE WHEN u.id IS NULL THEN NULL ELSE jsonb_build_object('name', u.name) END))`;

const currentReturned = Prisma.sql`
  EXISTS (SELECT 1 FROM "GradeRevision" g
    WHERE g."workspaceId" = t."workspaceId" AND g."attemptId" = current.id AND g.state = 'RETURNED')`;

const targetReviewFlags = Prisma.sql`
  ${currentReturned} AS returned,
        EXISTS (SELECT 1 FROM "GradeRevision" g
          WHERE g."workspaceId" = t."workspaceId" AND g."attemptId" = current.id AND g.state = 'DRAFT') AS "hasGradeDraft",
        EXISTS (SELECT 1 FROM "SubmissionAttempt" attempt
          JOIN "GradeRevision" g ON g."workspaceId" = attempt."workspaceId" AND g."attemptId" = attempt.id
          JOIN "GradeDispute" d ON d."workspaceId" = g."workspaceId" AND d."gradeRevisionId" = g.id
          WHERE attempt."workspaceId" = t."workspaceId" AND attempt."submissionId" = s.id
            AND attempt.state <> 'DRAFT' AND d.status = 'PENDING') AS "disputePending"`;

async function readGradingTargets(
  { tx, workspaceId }: TeacherScope,
  assignmentIds: string[],
  now: Date,
  options: { studentId?: string; includeOfficialGrade?: boolean } = {},
) {
  // Truyền danh sách bài như một tham số mảng. Prisma nạp quan hệ lồng nhau
  // bằng các danh sách khóa ghép và có thể vượt giới hạn tham số của PostgreSQL.
  const filter = Prisma.sql`
    t."workspaceId" = ${workspaceId} AND t."assignmentId" = ANY(${assignmentIds}::text[])
    ${options.studentId ? Prisma.sql`AND m."studentId" = ${options.studentId}` : Prisma.empty}`;
  const [targets, returnedGrades] = await Promise.all([
    tx.$queryRaw<GradingTargetRow[]>`
      SELECT t.id, t."assignmentId", t.source, t."assignedAt", t."revokedAt", t."individualDueAt",
        ${targetMember} AS membership,
        a.status AS "assignmentStatus", a."dueAt" AS "assignmentDueAt", a."allowLate" AS "assignmentAllowLate", revision.quiz->'assessment'->>'result' AS "quizResult",
        r.id AS "resubmitId", r."dueAt" AS "resubmitDueAt",
        current.id AS "attemptId", current."submittedAt", COALESCE(current.late, false) AS late,
        ${targetReviewFlags}
      ${targetSubmissionFrom}
      ${targetMemberJoin}
      JOIN "Assignment" a ON a."workspaceId" = t."workspaceId" AND a.id = t."assignmentId"
      LEFT JOIN "AssignmentRevision" revision ON revision.id = a."currentRevisionId"
      ${targetCurrentJoin}
      WHERE ${filter}`,
    options.includeOfficialGrade
      ? tx.$queryRaw<
          (GradedAttempt<OfficialCandidate> & { targetId: string })[]
        >`
          SELECT t.id AS "targetId", attempt.number, attempt.state,
            jsonb_agg(jsonb_build_object('number', g.number, 'state', g.state, 'mode', g.mode,
              'score', g.score, 'maxScore', g."maxScore", 'passed', g.passed)) AS grades
          ${targetSubmissionFrom}
          JOIN "SubmissionAttempt" attempt ON attempt."workspaceId" = s."workspaceId" AND attempt."submissionId" = s.id
          JOIN "GradeRevision" g ON g."workspaceId" = attempt."workspaceId" AND g."attemptId" = attempt.id AND g.state = 'RETURNED'
          WHERE ${filter} AND attempt.state <> 'DRAFT'
          GROUP BY t.id, attempt.id`
      : [],
  ]);
  const grades = groupById(returnedGrades, (row) => row.targetId);
  const groups = groupById(targets, (target) => target.assignmentId);
  const result = new Map<string, AssignmentTargetRow[]>();
  for (const [id, rows] of groups)
    result.set(
      id,
      rows
        .map((row) => gradingTarget(row, now, grades.get(row.id) ?? []))
        .sort((a, b) => a.student.name.localeCompare(b.student.name, "vi")),
    );
  return result;
}

/**
 * Các bài để lần lượt mở trên màn chấm. Ngoài lần nộp hiện hành còn có lần nộp
 * cũ đang chờ trả lời đề nghị hoặc có bản sửa chưa trả: cờ gắn với đúng lần nộp
 * đó, nên "bài tiếp theo" không đưa nhầm sang lần nộp mới hơn.
 */
async function readAttemptNavigation(
  { tx, workspaceId }: TeacherScope,
  assignmentId: string,
) {
  const rows = await tx.$queryRaw<
    {
      id: string;
      number: number;
      membership: GradingTargetRow["membership"];
      ungraded: boolean;
      drafts: boolean;
      disputes: boolean;
    }[]
  >`
    SELECT * FROM (
      SELECT attempt.id, attempt.number, ${targetMember} AS membership,
        current.id IS NOT NULL AS "isCurrent",
        (current.id IS NOT NULL AND r.id IS NULL AND NOT ${currentReturned}) AS ungraded,
        EXISTS (SELECT 1 FROM "GradeRevision" g
          WHERE g."workspaceId" = t."workspaceId" AND g."attemptId" = attempt.id AND g.state = 'DRAFT'
            AND (current.id IS NOT NULL OR g.number > 1)) AS drafts,
        EXISTS (SELECT 1 FROM "GradeRevision" g
          JOIN "GradeDispute" d ON d."workspaceId" = g."workspaceId" AND d."gradeRevisionId" = g.id
          WHERE g."workspaceId" = t."workspaceId" AND g."attemptId" = attempt.id AND d.status = 'PENDING') AS disputes
      ${targetSubmissionFrom}
      ${targetMemberJoin}
      JOIN "SubmissionAttempt" attempt ON attempt."workspaceId" = s."workspaceId"
        AND attempt."submissionId" = s.id AND attempt.state <> 'DRAFT'
      LEFT JOIN "SubmissionAttempt" current ON current."workspaceId" = attempt."workspaceId"
        AND current.id = attempt.id AND current.id = s."currentAttemptId"
      LEFT JOIN "ResubmitRequest" r ON r."workspaceId" = t."workspaceId" AND r."targetId" = t.id AND r.status = 'OPEN'
      WHERE t."workspaceId" = ${workspaceId} AND t."assignmentId" = ${assignmentId}
    ) item WHERE "isCurrent" OR drafts OR disputes`;
  return rows
    .map(({ membership, ...row }) => ({
      ...row,
      name: memberDto(membership).name,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi") || a.number - b.number);
}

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
      trashedAt: null,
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
  if (assignments.length === 0) return [];
  const targets = await readGradingTargets(
    scope,
    assignments.map((item) => item.id),
    await dbNow(tx),
    { studentId: filter.studentId, includeOfficialGrade: true },
  );
  return assignments.map((a) => ({
    id: a.id,
    classId: a.classId,
    className: a.classroom.name,
    canGrade: writable && classAllows("grading", a.classroom.status),
    title: a.currentRevision?.title || a.code,
    mode: a.currentRevision?.gradeMode ?? "FEEDBACK_ONLY",
    maxScore: a.currentRevision?.maxScore?.toString() ?? null,
    targets: (targets.get(a.id) ?? []).map((r) => ({
      ...r,
      submittedAt: r.submittedAt?.toISOString() ?? null,
    })),
  }));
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
      where: {
        workspaceId,
        id,
        state: { not: "DRAFT" },
        submission: { target: { assignment: { trashedAt: null } } },
      },
      select: {
        id: true,
        number: true,
        submittedAt: true,
        text: true,
        links: true,
        quizAnswers: true,
        quizAutoScores: true,
        quizTabSwitches: true,
        state: true,
        late: true,
        revision: {
          select: {
            id: true,
            title: true,
            number: true,
            body: true,
            quiz: true,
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
            quizMarks: true,
            passed: true,
            feedback: true,
            changeReason: true,
            returnedAt: true,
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
                    code: true,
                    classroom: {
                      select: { status: true, name: true, timezone: true },
                    },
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
    const navigation = await readAttemptNavigation(scope, target.assignmentId);
    return {
      id,
      number: attempt.number,
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      revisionNumber: attempt.revision.number,
      title: attempt.revision.title,
      className: target.assignment.classroom.name,
      timeZone: target.assignment.classroom.timezone,
      assignmentCode: target.assignment.code,
      assignmentId: target.assignmentId,
      student: memberDto(target.membership),
      text: attempt.text,
      links: attempt.links as M05Link[],
      prompt: attempt.revision.body,
      quiz: readQuiz(attempt.revision.quiz),
      quizAnswers: quizAnswersSchema.parse(attempt.quizAnswers),
      quizTabSwitches: attempt.quizTabSwitches,
      quizAutoScores: attempt.quizAutoScores as Record<string, number | null>,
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
      order: navigation.map((row) => row.id),
      remaining: navigation.flatMap(({ id, ungraded, drafts, disputes }) =>
        ungraded || drafts || disputes
          ? [{ id, ungraded, drafts, disputes }]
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
      current:
        attempt.submission.currentAttemptId === id ||
        (attempt.state === "RETAINED" &&
          Boolean(readQuiz(attempt.revision.quiz)?.assessment)),
      note: attempt.privateNote,
      grades: attempt.grades.map(({ attachments, ...g }) => ({
        ...g,
        quizMarks: quizMarksSchema.parse(g.quizMarks),
        returnedAt: g.returnedAt?.toISOString() ?? null,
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
            submission: {
              target: {
                assignment: { classId: filter.classId, trashedAt: null },
              },
            },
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
    const historyTargetJoin = Prisma.sql`
      JOIN "SubmissionAttempt" attempt ON attempt."workspaceId" = g."workspaceId" AND attempt.id = g."attemptId"
      JOIN "Submission" s ON s."workspaceId" = attempt."workspaceId" AND s.id = attempt."submissionId"
      JOIN "AssignmentTarget" t ON t."workspaceId" = s."workspaceId" AND t.id = s."targetId"`;
    const pending = await tx.assignment.findMany({
      where: {
        workspaceId,
        trashedAt: null,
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
    if (pending.length === 0) return [];
    const assignmentIds = pending.map((assignment) => assignment.id);
    const now = await dbNow(tx);
    const [allTargets, allDrafts, allDisputes] = await Promise.all([
      readGradingTargets(scope, assignmentIds, now),
      tx.$queryRaw<
        (Parameters<typeof validateGrade>[0] &
          Parameters<typeof validateGrade>[1] & {
            id: string;
            attemptId: string;
            version: number;
            number: number;
            assignmentId: string;
            targetId: string;
            attachmentNotReady: boolean;
          })[]
      >`
        SELECT g.id, g."attemptId", g.version, g.number, g.mode, g."maxScore", g.score, g.passed, g.feedback,
          t."assignmentId", t.id AS "targetId",
          EXISTS (SELECT 1 FROM "GradeAttachment" f
            JOIN "MediaAsset" asset ON asset."workspaceId" = f."workspaceId" AND asset.id = f."assetId"
            WHERE f."workspaceId" = g."workspaceId" AND f."gradeRevisionId" = g.id AND asset.status <> 'READY'
          ) AS "attachmentNotReady"
        FROM "GradeRevision" g
        ${historyTargetJoin}
        WHERE g."workspaceId" = ${workspaceId} AND g.state = 'DRAFT' AND t."assignmentId" = ANY(${assignmentIds}::text[])`,
      tx.$queryRaw<
        {
          id: string;
          assignmentId: string;
          targetId: string;
          attemptId: string;
          attemptNumber: number;
        }[]
      >`
        SELECT d.id, t."assignmentId", t.id AS "targetId", g."attemptId", attempt.number AS "attemptNumber"
        FROM "GradeDispute" d
        JOIN "GradeRevision" g ON g."workspaceId" = d."workspaceId" AND g.id = d."gradeRevisionId"
        ${historyTargetJoin}
        WHERE d."workspaceId" = ${workspaceId} AND d.status = 'PENDING' AND t."assignmentId" = ANY(${assignmentIds}::text[])
        ORDER BY d."createdAt", d.id`,
    ]);
    const drafts = groupById(allDrafts, (d) => d.assignmentId);
    const disputes = groupById(allDisputes, (d) => d.assignmentId);
    const groups = pending.map((a) => {
      const targets = allTargets.get(a.id) ?? [];
      // Theo người được giao, không theo lần nộp hiện hành: lần nộp cũ vẫn có tên.
      const byId = new Map(targets.map((t) => [t.id, t]));
      return {
        id: a.id,
        title: a.currentRevision?.title ?? "",
        classId: a.classId,
        className: a.classroom.name,
        stats: statsOf(targets),
        disputes: (disputes.get(a.id) ?? []).map((d) => ({
          id: d.id,
          attemptId: d.attemptId,
          attemptNumber: d.attemptNumber,
          name: byId.get(d.targetId)?.student.name ?? "",
        })),
        ungraded: targets.flatMap((t) =>
          t.needsGrading && t.attemptId ? [t.attemptId] : [],
        ),
        drafts: (drafts.get(a.id) ?? []).map((d) => ({
          id: d.id,
          attemptId: d.attemptId,
          version: d.version,
          name: byId.get(d.targetId)?.student.name ?? "",
          mode: d.mode,
          score: d.score?.toString() ?? null,
          maxScore: d.maxScore?.toString() ?? null,
          passed: d.passed ?? null,
          reason:
            d.number > 1
              ? "CHANGE_REASON_REQUIRED"
              : byId.get(d.targetId)?.attemptId !== d.attemptId
                ? "GRADE_DRAFT_STALE"
                : (validateGrade(d, d)?.code ??
                  (d.attachmentNotReady ? "OBJECT_NOT_READY" : null)),
        })),
      };
    });
    return groups
      .filter((g) => g.disputes.length || g.ungraded.length || g.drafts.length)
      .sort((a, b) => b.disputes.length - a.disputes.length);
  });
}
