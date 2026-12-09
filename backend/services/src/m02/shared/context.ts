import {
  actorTransaction,
  tenantTransaction,
  type Prisma,
} from "@qllh/database";
import { DomainError } from "@qllh/domain";
import { requireTeacher, type M01Actor } from "../../m01/shared";

export type M02Actor = M01Actor;

/**
 * Workspace của giáo viên luôn resolve từ bản ghi cấp phát phía server
 * (không nhận workspaceId từ client), rồi mới mở ngữ cảnh tenant.
 */
export async function resolveTeacherWorkspaceId(actor: M02Actor) {
  requireTeacher(actor);
  const provisioning = await actorTransaction(actor, (tx) =>
    tx.teacherProvisioning.findFirst({
      where: { userId: actor.id },
      select: { workspaceId: true },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!provisioning)
    throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
  return provisioning.workspaceId;
}

export type TeacherScope = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  actor: M02Actor;
};

/**
 * Transaction tenant cho giáo viên. `write: true` chặn mọi thay đổi khi
 * workspace không ACTIVE (khóa/đang đóng/lưu trữ) — đọc vẫn được phép.
 */
export async function teacherTransaction<T>(
  actor: M02Actor,
  options: { write: boolean },
  work: (scope: TeacherScope) => Promise<T>,
) {
  const workspaceId = await resolveTeacherWorkspaceId(actor);
  return tenantTransaction(actor, workspaceId, async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, ownerId: actor.id },
      select: { status: true },
    });
    if (!workspace)
      throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
    if (options.write && workspace.status !== "ACTIVE")
      throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
    return work({ tx, workspaceId, actor });
  });
}
