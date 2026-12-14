/**
 * Đọc bài tập phía giáo viên (thiết kế 12.1, 12.2, 12.4): danh sách dùng chung
 * cho menu Bài tập, tab lớp và ô Bài tập của buổi; trang chi tiết; việc cần làm.
 */
import { Prisma } from "@qllh/database";
import {
  assignmentListSchema,
  assignmentStage,
  classAllows,
  toSearchText,
  type AssignmentStage,
} from "@qllh/domain";
import type { M02Actor } from "../../m02/shared";
import { dbNow, teacherTransaction } from "../shared/context";
import { m05Error } from "../shared/errors";
import {
  hasGrades,
  loadClass,
  readLinks,
  readQuiz,
  revisionFiles,
  type Scope,
  type Tx,
} from "./common";

import { assignmentsWritable } from "./publish";

/** "Sắp đến hạn": trong 3 ngày tới. */
const DUE_SOON_MS = 3 * 86_400_000;

// ---------------------------------------------------------------------------
// Số đếm
// ---------------------------------------------------------------------------

export type AssignmentCounts = {
  assigned: number;
  submitted: number;
  late: number;
  ungraded: number;
  gradeDrafts: number;
  returned: number;
  disputes: number;
};
const noCounts: AssignmentCounts = {
  assigned: 0,
  submitted: 0,
  late: 0,
  ungraded: 0,
  gradeDrafts: 0,
  returned: 0,
  disputes: 0,
};

/** Đếm theo bài; người đã bị thu hồi không tính. Chờ nộp lại = chưa nộp. */
function countsSql(where: Prisma.Sql) {
  return Prisma.sql`
    SELECT t."assignmentId",
      count(*)::int AS assigned,
      count(*) FILTER (WHERE x.submitted)::int AS submitted,
      count(*) FILTER (WHERE x.submitted AND cur.late)::int AS late,
      count(*) FILTER (WHERE x.submitted AND NOT x.returned)::int AS ungraded,
      count(*) FILTER (WHERE x.draft)::int AS "gradeDrafts",
      count(*) FILTER (WHERE x.submitted AND x.returned)::int AS returned,
      COALESCE(sum(x.disputes), 0)::int AS disputes
    FROM "AssignmentTarget" t
    LEFT JOIN "Submission" s ON s."targetId" = t.id
    LEFT JOIN "SubmissionAttempt" cur ON cur.id = s."currentAttemptId"
    CROSS JOIN LATERAL (
      SELECT
        cur.id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM "ResubmitRequest" q
          WHERE q."targetId" = t.id AND q.status = 'OPEN') AS submitted,
        EXISTS (SELECT 1 FROM "GradeRevision" g
          WHERE g."attemptId" = cur.id AND g.state = 'RETURNED') AS returned,
        EXISTS (SELECT 1 FROM "GradeRevision" g
          WHERE g."attemptId" = cur.id AND g.state = 'DRAFT') AS draft,
        (SELECT count(*) FROM "GradeDispute" d
          JOIN "GradeRevision" g ON g.id = d."gradeRevisionId"
          JOIN "SubmissionAttempt" a ON a.id = g."attemptId"
          WHERE a."submissionId" = s.id AND d.status = 'PENDING') AS disputes
    ) x
    WHERE t."revokedAt" IS NULL AND ${where}
    GROUP BY t."assignmentId"`;
}

const inClass = (workspaceId: string, classId?: string) =>
  Prisma.sql`t."workspaceId" = ${workspaceId} AND EXISTS (
    SELECT 1 FROM "Assignment" a
    WHERE a."workspaceId" = t."workspaceId" AND a.id = t."assignmentId" AND a."trashedAt" IS NULL
      ${classId ? Prisma.sql`AND a."classId" = ${classId}` : Prisma.empty}
  )`;

async function countsFor(tx: Tx, workspaceId: string, ids: string[]) {
  if (!ids.length) return new Map<string, AssignmentCounts>();
  const rows = await tx.$queryRaw<
    Array<AssignmentCounts & { assignmentId: string }>
  >(
    countsSql(
      Prisma.sql`t."workspaceId" = ${workspaceId} AND t."assignmentId" = ANY(${ids})`,
    ),
  );
  return new Map(
    rows.map(({ assignmentId, ...counts }) => [assignmentId, counts]),
  );
}

/** Tổng việc chấm còn dở của một lớp (cảnh báo trước khi kết thúc lớp). */
export async function classCounts(
  tx: Tx,
  workspaceId: string,
  classId: string,
) {
  const [row] = await tx.$queryRaw<
    Array<Pick<AssignmentCounts, "ungraded" | "gradeDrafts">>
  >`SELECT COALESCE(sum(c.ungraded), 0)::int AS ungraded,
      COALESCE(sum(c."gradeDrafts"), 0)::int AS "gradeDrafts"
    FROM (${countsSql(inClass(workspaceId, classId))}) c`;
  return row!;
}

// ---------------------------------------------------------------------------
// Danh sách
// ---------------------------------------------------------------------------

import { pendingSchedule, scheduledAssignments } from "./release-store";

const rowSelect = {
  id: true,
  code: true,
  kind: true,
  scope: true,
  status: true,
  releases: { where: pendingSchedule, select: { publishAt: true }, take: 1 },
  publishFailureReasons: true,
  publishedAt: true,
  dueAt: true,
  allowLate: true,
  version: true,
  updatedAt: true,
  draftMembershipIds: true,
  draftRevisionId: true,
  classroom: {
    select: { id: true, code: true, name: true, status: true, timezone: true },
  },
  lesson: { select: { id: true, code: true, title: true, startsAt: true } },
  currentRevision: { select: { title: true } },
  draftRevision: { select: { title: true } },
} satisfies Prisma.AssignmentSelect;

function rowDto(
  row: Prisma.AssignmentGetPayload<{ select: typeof rowSelect }>,
  counts: AssignmentCounts,
) {
  const scheduledPublishAt = row.releases[0]?.publishAt ?? null;
  return {
    id: row.id,
    code: row.code,
    /** Học viên đang thấy tiêu đề này; nháp chưa đặt tên thì rỗng. */
    title: row.currentRevision?.title ?? row.draftRevision?.title ?? "",
    kind: row.kind,
    scope: row.scope,
    stage: assignmentStage({ ...row, scheduledPublishAt }),
    scheduledPublishAt,
    publishFailureReasons: row.publishFailureReasons,
    publishedAt: row.publishedAt,
    dueAt: row.dueAt,
    allowLate: row.allowLate,
    version: row.version,
    updatedAt: row.updatedAt,
    /** Đã công bố mà còn bản sửa đề chưa đăng. */
    hasPendingRevision: row.status !== "DRAFT" && row.draftRevisionId !== null,
    class: row.classroom,
    writable: assignmentsWritable(row.classroom.status),
    lesson: row.lesson,
    counts,
  };
}
export type AssignmentRow = ReturnType<typeof rowDto>;

const stageWhere: Record<AssignmentStage, Prisma.AssignmentWhereInput> = {
  DRAFT: { status: "DRAFT", NOT: scheduledAssignments },
  SCHEDULED: { status: "DRAFT", ...scheduledAssignments },
  OPEN: { status: "PUBLISHED" },
  CLOSED: { status: "CLOSED" },
  WITHDRAWN: { status: "WITHDRAWN" },
};

export async function listAssignments(actor: M02Actor, rawInput: unknown) {
  const input = assignmentListSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const base: Prisma.AssignmentWhereInput = {
        workspaceId,
        trashedAt: null,
        ...(input.classId ? { classId: input.classId } : {}),
        ...(input.lessonId ? { lessonId: input.lessonId } : {}),
        ...(input.withoutLesson ? { lessonId: null } : {}),
        ...(input.kind ? { kind: input.kind } : {}),
        ...(input.q ? { searchText: { contains: toSearchText(input.q) } } : {}),
        ...(input.due === "NONE"
          ? { dueAt: null, status: "PUBLISHED" }
          : input.due === "PAST"
            ? { dueAt: { lte: now }, status: "PUBLISHED" }
            : input.due === "SOON"
              ? {
                  status: "PUBLISHED",
                  dueAt: {
                    gt: now,
                    lte: new Date(now.getTime() + DUE_SOON_MS),
                  },
                }
              : {}),
      };
      const where: Prisma.AssignmentWhereInput = input.stage
        ? { AND: [base, stageWhere[input.stage]] }
        : base;
      const offset = input.cursor ? Number.parseInt(input.cursor, 10) || 0 : 0;
      const [rows, total, stages] = await Promise.all([
        tx.assignment.findMany({
          where,
          select: rowSelect,
          orderBy:
            input.due === "SOON" || input.due === "PAST"
              ? [{ dueAt: "asc" }, { id: "asc" }]
              : [{ createdAt: "desc" }, { id: "asc" }],
          skip: offset,
          take: input.limit + 1,
        }),
        tx.assignment.count({ where }),
        stageCounts(tx, base),
      ]);
      const page = rows.slice(0, input.limit);
      const counts = await countsFor(
        tx,
        workspaceId,
        page.map((row) => row.id),
      );
      return {
        items: page.map((row) => rowDto(row, counts.get(row.id) ?? noCounts)),
        total,
        stages,
        nextCursor:
          rows.length > input.limit ? String(offset + input.limit) : null,
        now,
      };
    },
  );
}

/** Số trên từng chip trạng thái, theo các bộ lọc khác đang chọn. */
async function stageCounts(tx: Tx, where: Prisma.AssignmentWhereInput) {
  const [groups, scheduled] = await Promise.all([
    tx.assignment.groupBy({ by: ["status"], where, _count: { _all: true } }),
    tx.assignment.count({ where: { AND: [where, stageWhere.SCHEDULED] } }),
  ]);
  const of = (status: string) =>
    groups.find((group) => group.status === status)?._count._all ?? 0;
  return {
    DRAFT: of("DRAFT") - scheduled,
    SCHEDULED: scheduled,
    OPEN: of("PUBLISHED"),
    CLOSED: of("CLOSED"),
    WITHDRAWN: of("WITHDRAWN"),
  } satisfies Record<AssignmentStage, number>;
}

/** "Việc cần làm" ở đầu danh sách: bài có bài nộp chờ chấm, kết quả chưa trả. */
export async function assignmentTodos(
  actor: M02Actor,
  filter: { classId?: string } = {},
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.$queryRaw<
        Array<AssignmentCounts & { assignmentId: string }>
      >`
        SELECT * FROM (${countsSql(inClass(workspaceId, filter.classId))}) c
        WHERE c.ungraded > 0 OR c."gradeDrafts" > 0 OR c.disputes > 0`;
      const totals = {
        ungraded: 0,
        gradeDrafts: 0,
        disputes: 0,
      };
      for (const row of rows) {
        totals.ungraded += row.ungraded;
        totals.gradeDrafts += row.gradeDrafts;
        totals.disputes += row.disputes;
      }
      const top = [...rows]
        .sort((a, b) => b.disputes - a.disputes || b.ungraded - a.ungraded)
        .slice(0, 3);
      const assignments = await tx.assignment.findMany({
        where: {
          workspaceId,
          trashedAt: null,
          id: { in: top.map((row) => row.assignmentId) },
        },
        select: rowSelect,
      });
      const failedWhere: Prisma.AssignmentWhereInput = {
        workspaceId,
        trashedAt: null,
        ...(filter.classId ? { classId: filter.classId } : {}),
        status: "DRAFT",
        publishFailedAt: { not: null },
      };
      const failed = await tx.assignment.findMany({
        where: failedWhere,
        select: rowSelect,
        orderBy: [{ publishFailedAt: "desc" }, { id: "asc" }],
        take: 3,
      });
      return {
        /** Hẹn đăng không thành, còn chờ giáo viên đăng lại. */
        publishFailed: {
          count: await tx.assignment.count({ where: failedWhere }),
          items: failed.map((row) => rowDto(row, noCounts)),
        },
        totals,
        assignments: rows.length,
        items: top.flatMap((row) => {
          const found = assignments.find(
            (item) => item.id === row.assignmentId,
          );
          const { assignmentId, ...counts } = row;
          void assignmentId;
          return found ? [rowDto(found, counts)] : [];
        }),
      };
    },
  );
}

// ---------------------------------------------------------------------------
// Chi tiết
// ---------------------------------------------------------------------------

async function personNames({ tx }: Scope, ids: Array<string | null>) {
  const unique = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  if (!unique.length) return new Map<string, string>();
  const users = await tx.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true },
  });
  return new Map(users.map((user) => [user.id, user.name]));
}

export async function getAssignment(actor: M02Actor, assignmentId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const row = await tx.assignment.findFirst({
        where: { id: assignmentId, workspaceId, trashedAt: null },
        select: {
          ...rowSelect,
          classId: true,
          workspace: { select: { status: true } },
          allowedForms: true,
          notifyOnPublish: true,
          closedAt: true,
          closeReason: true,
          withdrawnAt: true,
          withdrawReason: true,
          currentRevisionId: true,
          revisions: {
            where: { publishedAt: { not: null } },
            orderBy: { number: "desc" },
          },
          dueChanges: {
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 50,
            include: {
              target: {
                select: {
                  membership: {
                    select: {
                      alias: true,
                      student: {
                        select: {
                          code: true,
                          user: { select: { name: true } },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!row) throw m05Error("ASSIGNMENT_NOT_FOUND");
      const shownId = row.currentRevisionId ?? row.draftRevisionId;
      const shown = await tx.assignmentRevision.findFirst({
        where: { id: shownId ?? "", workspaceId },
      });
      if (!shown) throw m05Error("ASSIGNMENT_NOT_FOUND");
      const [klass, files, counts, gradeLocked, now, names, pinned] =
        await Promise.all([
          loadClass(scope, row.classId),
          revisionFiles(scope, shown.id),
          countsFor(tx, workspaceId, [row.id]),
          hasGrades(scope, row.id),
          dbNow(tx),
          personNames(scope, [
            ...row.revisions.map((revision) => revision.publishedById),
            ...row.dueChanges.map((change) => change.actorId),
          ]),
          // Số học viên còn giữ bài nộp theo từng bản đề.
          tx.submissionAttempt.groupBy({
            by: ["revisionId"],
            where: {
              workspaceId,
              currentOf: { is: { target: { is: { assignmentId: row.id } } } },
            },
            _count: { _all: true },
          }),
        ]);
      const pinnedBy = new Map(
        pinned.map((group) => [group.revisionId, group._count._all]),
      );
      const { revisions, dueChanges } = row;
      return {
        ...rowDto(row, counts.get(row.id) ?? noCounts),
        class: klass,
        canTrash:
          row.workspace.status === "ACTIVE" &&
          classAllows("assignmentTrash", klass.status),
        now,
        allowedForms: row.allowedForms,
        notifyOnPublish: row.notifyOnPublish,
        draftStudents: row.draftMembershipIds.length,
        closedAt: row.closedAt,
        closeReason: row.closeReason,
        withdrawnAt: row.withdrawnAt,
        withdrawReason: row.withdrawReason,
        gradeLocked,
        content: {
          title: shown.title,
          body: shown.body,
          quiz: readQuiz(shown.quiz),
          links: readLinks(shown.links),
          gradeMode: shown.gradeMode,
          maxScore: shown.maxScore === null ? null : Number(shown.maxScore),
          files,
        },
        revisions: revisions.map((revision) => ({
          id: revision.id,
          number: revision.number,
          title: revision.title,
          changeKind: revision.changeKind,
          changeNote: revision.changeNote,
          publishedAt: revision.publishedAt,
          publishedBy: names.get(revision.publishedById ?? "") ?? null,
          isCurrent: revision.id === row.currentRevisionId,
          submissions: pinnedBy.get(revision.id) ?? 0,
        })),
        dueChanges: dueChanges.map((change) => ({
          id: change.id,
          kind: change.kind,
          fromDueAt: change.fromDueAt,
          toDueAt: change.toDueAt,
          reason: change.reason,
          createdAt: change.createdAt,
          actor: names.get(change.actorId) ?? null,
          studentName: change.target
            ? (change.target.membership.alias ??
              change.target.membership.student.user?.name ??
              change.target.membership.student.code)
            : null,
        })),
      };
    },
  );
}
export type AssignmentDetail = Awaited<ReturnType<typeof getAssignment>>;

/** Nội dung một bản đề cũ (lịch sử bản đề ở tab Đề bài). */
export async function getAssignmentRevision(
  actor: M02Actor,
  assignmentId: string,
  revisionId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const revision = await tx.assignmentRevision.findFirst({
        where: {
          id: revisionId,
          assignmentId,
          workspaceId,
          assignment: { trashedAt: null },
          publishedAt: { not: null },
        },
      });
      if (!revision) throw m05Error("ASSIGNMENT_NOT_FOUND");
      return {
        id: revision.id,
        number: revision.number,
        title: revision.title,
        body: revision.body,
        quiz: readQuiz(revision.quiz),
        links: readLinks(revision.links),
        gradeMode: revision.gradeMode,
        maxScore: revision.maxScore === null ? null : Number(revision.maxScore),
        files: await revisionFiles({ tx, workspaceId }, revision.id),
      };
    },
  );
}
