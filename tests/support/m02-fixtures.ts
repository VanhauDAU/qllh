import type { createDatabaseClient } from "@qllh/database";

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
