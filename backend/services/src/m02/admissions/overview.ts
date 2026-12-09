import type { Prisma } from "@qllh/database";
import { admissionOverviewQuerySchema } from "@qllh/domain";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { dbNow } from "../shared/coordinator";

function range(from?: string, to?: string) {
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00.000Z`) } : {}),
    ...(to
      ? { lt: new Date(Date.parse(`${to}T00:00:00.000Z`) + 86_400_000) }
      : {}),
  };
}

export async function getAdmissionOverview(actor: M02Actor, rawQuery: unknown) {
  const query = admissionOverviewQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const classWhere = query.classId ? { classId: query.classId } : {};
      const applicationWhere: Prisma.ApplicationWhereInput = {
        workspaceId,
        ...classWhere,
        status: { not: "UNVERIFIED" },
        submittedAt: range(query.from, query.to),
      };
      const invitationWhere: Prisma.InvitationWhereInput = {
        workspaceId,
        ...classWhere,
        issuedAt: range(query.from, query.to),
      };
      const waitlistWhere: Prisma.WaitlistEntryWhereInput = {
        workspaceId,
        ...classWhere,
        joinedAt: range(query.from, query.to),
      };
      const [applications, pendingInvitations, activeHolds, waiting] =
        await Promise.all([
          tx.application.groupBy({
            by: ["status"],
            where: applicationWhere,
            _count: { _all: true },
          }),
          tx.invitation.count({
            where: {
              ...invitationWhere,
              status: "PENDING",
              expiresAt: { gt: now },
            },
          }),
          tx.seatHold.count({
            where: {
              workspaceId,
              ...classWhere,
              status: "HELD",
              expiresAt: { gt: now },
              createdAt: range(query.from, query.to),
            },
          }),
          tx.waitlistEntry.count({
            where: { ...waitlistWhere, status: "WAITING" },
          }),
        ]);
      const counts = Object.fromEntries(
        applications.map((row) => [row.status, row._count._all]),
      );
      const total = applications.reduce((sum, row) => sum + row._count._all, 0);
      return {
        applications: counts,
        totalApplications: total,
        pendingInvitations,
        activeHolds,
        waiting,
        enrolmentRate: total ? (counts.ENROLLED ?? 0) / total : null,
      };
    },
  );
}
