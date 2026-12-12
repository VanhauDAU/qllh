import type { createDatabaseClient } from "@qllh/database";
import { cleanupM03 } from "./m03-fixtures";
import { cleanupM04 } from "./m04-fixtures";
import { cleanupM05 } from "./m05-fixtures";

type Owner = ReturnType<typeof createDatabaseClient>;

/**
 * Xóa dữ liệu M02 của các workspace/user tạm theo thứ tự phụ thuộc. Gọi từ
 * cleanupFixtures trước khi xóa workspace (FK M02 là Restrict).
 */
export async function cleanupM02(
  owner: Owner,
  workspaceIds: string[],
  userIds: string[],
) {
  const ws = { workspaceId: { in: workspaceIds } };
  await owner.notification.deleteMany({
    where: { OR: [{ userId: { in: userIds } }, ws] },
  });
  await owner.consentRecord.deleteMany({ where: { userId: { in: userIds } } });
  await owner.ageAssessment.deleteMany({ where: { userId: { in: userIds } } });
  if (workspaceIds.length === 0) return;
  const [applications, invitations] = await Promise.all([
    owner.application.findMany({ where: ws, select: { id: true } }),
    owner.invitation.findMany({ where: ws, select: { id: true } }),
  ]);
  await owner.consentRecord.deleteMany({
    where: {
      OR: [
        { applicationId: { in: applications.map((row) => row.id) } },
        { invitationId: { in: invitations.map((row) => row.id) } },
      ],
    },
  });
  await owner.rateLimit.deleteMany({
    where: { key: { in: workspaceIds.map((id) => `m02-app-ws:${id}`) } },
  });
  // Outbox M02 chỉ chứa id (không chứa suffix): dọn theo workspace.
  const events = await owner.$queryRaw<{ id: string }[]>`
    SELECT id FROM "OutboxEvent" WHERE payload->>'workspaceId' = ANY(${workspaceIds})`;
  const eventIds = events.map((event) => event.id);
  await owner.notification.deleteMany({
    where: { outboxEventId: { in: eventIds } },
  });
  await owner.emailDelivery.deleteMany({
    where: { outboxEventId: { in: eventIds } },
  });
  await owner.outboxEvent.deleteMany({ where: { id: { in: eventIds } } });
  // M05 tham chiếu membership/buổi/phiên bản tài liệu: dọn đầu tiên.
  await cleanupM05(owner, workspaceIds);
  // M04 tham chiếu buổi/lớp/đối tượng, M03 tham chiếu membership/lớp: dọn trước.
  await cleanupM04(owner, workspaceIds);
  await cleanupM03(owner, workspaceIds);
  // Mật khẩu tạm do giáo viên cấp (ADR 0009) tham chiếu lớp/workspace.
  await owner.studentCredentialIssue.deleteMany({ where: ws });
  await owner.completionSnapshot.deleteMany({ where: ws });
  await owner.receivable.deleteMany({ where: ws });
  await owner.membershipChange.deleteMany({ where: ws });
  await owner.membership.deleteMany({ where: ws });
  await owner.workspaceStudent.deleteMany({ where: ws });
  await owner.seatHold.deleteMany({ where: ws });
  await owner.invitation.updateMany({ where: ws, data: { replacesId: null } });
  await owner.invitation.deleteMany({ where: ws });
  await owner.waitlistEntry.deleteMany({ where: ws });
  await owner.applicationToken.deleteMany({ where: ws });
  await owner.applicationRevision.deleteMany({ where: ws });
  await owner.application.deleteMany({ where: ws });
  await owner.admissionFormVersion.deleteMany({ where: ws });
  await owner.classPrivateNote.deleteMany({ where: ws });
  await owner.classroom.deleteMany({ where: ws });
  await owner.course.deleteMany({ where: ws });
  await owner.codeCounter.deleteMany({ where: ws });
}
