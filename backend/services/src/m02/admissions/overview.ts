import type { Prisma } from "@qllh/database";
import { admissionOverviewQuerySchema } from "@qllh/domain";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { dbNow } from "../shared/coordinator";
import { teacherLocalDayRange } from "./date-range";

export async function getAdmissionOverview(actor: M02Actor, rawQuery: unknown) {
  const query = admissionOverviewQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const period = await teacherLocalDayRange(
        tx,
        actor.id,
        query.from,
        query.to,
      );
      const classWhere = query.classId ? { classId: query.classId } : {};
      const applicationWhere: Prisma.ApplicationWhereInput = {
        workspaceId,
        ...classWhere,
        status: { not: "UNVERIFIED" },
        submittedAt: period,
      };
      const invitationWhere: Prisma.InvitationWhereInput = {
        workspaceId,
        ...classWhere,
        issuedAt: period,
      };
      const waitlistWhere: Prisma.WaitlistEntryWhereInput = {
        workspaceId,
        ...classWhere,
        joinedAt: period,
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
              createdAt: period,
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
