import { studentListQuery } from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import { feeTermsView } from "../../m02/shared/fees";
import { m03Error } from "../shared/errors";
import { attendanceSummaries } from "./attendance-summary";

const studentInclude = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      profile: { select: { chineseName: true } },
    },
  },
  memberships: {
    include: {
      classroom: {
        select: {
          id: true,
          code: true,
          name: true,
          timezone: true,
          status: true,
        },
      },
      receivable: {
        select: {
          originalFee: true,
          feeUnit: true,
          feePolicy: true,
          feeChoice: true,
          currency: true,
        },
      },
      changes: { orderBy: [{ effectiveAt: "asc" }, { recordedAt: "asc" }] },
    },
  },
  tagLinks: { include: { tag: { select: { id: true, label: true } } } },
} satisfies Prisma.WorkspaceStudentInclude;

function summary(
  row: Prisma.WorkspaceStudentGetPayload<{ include: typeof studentInclude }>,
) {
  return {
    id: row.id,
    code: row.code,
    name: row.user?.name ?? "",
    chineseName: row.user?.profile?.chineseName ?? null,
    email: row.user?.email ?? null,
    joinedAt: row.joinedAt,
    memberships: row.memberships.map((m) => ({
      id: m.id,
      classId: m.classId,
      classCode: m.classroom.code,
      className: m.classroom.name,
      timezone: m.classroom.timezone,
      classStatus: m.classroom.status,
      status: m.status,
      keepSeat: m.keepSeat,
      joinedAt: m.joinedAt,
      endedAt: m.endedAt,
      expectedReturnAt: m.expectedReturnAt,
      version: m.version,
      fee: m.receivable
        ? {
            originalFee: String(m.receivable.originalFee),
            ...(({ feeUnit, feePolicy, feeChoice }) => ({
              unit: feeUnit,
              policy: feePolicy,
              choice: feeChoice,
            }))(feeTermsView(m.receivable)),
            currency: m.receivable.currency,
          }
        : null,
      changes: m.changes.map((c) => ({
        id: c.id,
        fromStatus: c.fromStatus,
        toStatus: c.toStatus,
        keepSeat: c.keepSeat,
        reason: c.reason,
        source: c.source,
        effectiveAt: c.effectiveAt,
        recordedAt: c.recordedAt,
        voidedAt: c.voidedAt,
      })),
    })),
    tags: row.tagLinks.map(({ tag }) => tag),
  };
}

export async function listStudents(actor: M02Actor, rawQuery: unknown) {
  const query = studentListQuery.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const where: Prisma.WorkspaceStudentWhereInput = {
        workspaceId,
        ...(query.classId || query.status
          ? {
              memberships: {
                some: {
                  ...(query.classId ? { classId: query.classId } : {}),
                  ...(query.status ? { status: query.status } : {}),
                },
              },
            }
          : {}),
        ...(query.tagId ? { tagLinks: { some: { tagId: query.tagId } } } : {}),
        ...(query.q
          ? {
              OR: [
                { code: { contains: query.q, mode: "insensitive" } },
                {
                  user: {
                    OR: [
                      { name: { contains: query.q, mode: "insensitive" } },
                      { email: { contains: query.q, mode: "insensitive" } },
                      {
                        profile: {
                          chineseName: {
                            contains: query.q,
                            mode: "insensitive",
                          },
                        },
                      },
                    ],
                  },
                },
              ],
            }
          : {}),
      };
      const rows = await tx.workspaceStudent.findMany({
        where,
        orderBy: [{ code: "asc" }, { id: "asc" }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
        include: studentInclude,
      });
      const page = rows.slice(0, query.limit);
      const attendance = await attendanceSummaries(
        tx,
        workspaceId,
        page.flatMap((row) => row.memberships),
      );
      return {
        items: page.map((row) => ({
          ...summary(row),
          attendance: attendance.student.get(row.id) ?? null,
        })),
        nextCursor:
          rows.length > query.limit ? rows[query.limit - 1]!.id : null,
      };
    },
  );
}

export async function getStudent(actor: M02Actor, studentId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.workspaceStudent.findFirst({
        where: { id: studentId, workspaceId },
        include: {
          ...studentInclude,
          notes: {
            select: {
              id: true,
              classId: true,
              body: true,
              version: true,
              updatedAt: true,
            },
          },
        },
      });
      if (!row) throw m03Error("STUDENT_NOT_FOUND");
      const [attendance, requests] = await Promise.all([
        attendanceSummaries(tx, workspaceId, row.memberships),
        tx.membershipRequest.findMany({
          where: {
            workspaceId,
            status: "PENDING",
            membershipId: { in: row.memberships.map((m) => m.id) },
          },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            membershipId: true,
            kind: true,
            version: true,
            reason: true,
            requestedStart: true,
            expectedReturn: true,
            createdAt: true,
          },
        }),
      ]);
      const base = summary(row);
      return {
        ...base,
        memberships: base.memberships.map((m) => ({
          ...m,
          attendance: attendance.membership.get(m.id) ?? null,
        })),
        attendance: attendance.student.get(row.id) ?? null,
        requests,
        notes: row.notes,
      };
    },
  );
}

export async function studentStats(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const [students, membershipGroups] = await Promise.all([
        tx.workspaceStudent.count({ where: { workspaceId } }),
        tx.membership.groupBy({
          by: ["status"],
          where: { workspaceId },
          _count: { _all: true },
        }),
      ]);
      return {
        students,
        memberships: Object.fromEntries(
          membershipGroups.map((g) => [g.status, g._count._all]),
        ),
        membershipTotal: membershipGroups.reduce(
          (n, g) => n + g._count._all,
          0,
        ),
      };
    },
  );
}

export async function listStudentTags(actor: M02Actor) {
  return teacherTransaction(actor, { write: false }, ({ tx, workspaceId }) =>
    tx.studentTag.findMany({
      where: { workspaceId },
      orderBy: { label: "asc" },
      select: { id: true, label: true },
    }),
  );
}
