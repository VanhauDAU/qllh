import { actorTransaction, tenantTransaction } from "@qllh/database";
import {
  DomainError,
  M01_LIMITS,
  quotaChangeSchema,
  workspaceProfileSchema,
  workspaceSlugSchema,
} from "@qllh/domain";
import {
  addDays,
  assertExpectedVersion,
  requireAdmin,
  requireTeacher,
  type M01Actor,
  writeAudit,
} from "./shared";

export async function getTeacherWorkspace(actor: M01Actor) {
  requireTeacher(actor);
  // Workspace RLS requires its ID in transaction context. Resolve the ID from
  // the server-owned provisioning record, then verify ownership under tenant RLS.
  const provisioning = await actorTransaction(actor, (tx) =>
    tx.teacherProvisioning.findFirst({
      where: { userId: actor.id },
      select: { workspaceId: true },
      orderBy: { createdAt: "desc" },
    }),
  );
  if (!provisioning)
    throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
  const workspace = await tenantTransaction(
    actor,
    provisioning.workspaceId,
    (tx) =>
      tx.workspace.findFirst({
        where: { id: provisioning.workspaceId, ownerId: actor.id },
        include: { profile: true, limits: true, usage: true },
      }),
  );
  if (!workspace) throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
  return workspace;
}

export async function updateWorkspaceProfile(
  actor: M01Actor,
  workspaceId: string,
  rawInput: unknown,
) {
  requireTeacher(actor);
  const input = workspaceProfileSchema.parse(rawInput);
  return tenantTransaction(actor, workspaceId, async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, ownerId: actor.id },
    });
    if (!workspace)
      throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
    const updated = await tx.workspace.update({
      where: { id: workspaceId },
      data: { name: input.name },
    });
    const profile = await tx.workspaceProfile.upsert({
      where: { workspaceId },
      create: {
        workspaceId,
        shortDescription: input.shortDescription,
        introduction: input.introduction,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address,
        socialLinks: input.socialLinks,
        brandColor: input.brandColor,
      },
      update: {
        shortDescription: input.shortDescription,
        introduction: input.introduction,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        address: input.address,
        socialLinks: input.socialLinks,
        brandColor: input.brandColor,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "workspace.profile.updated",
      targetType: "Workspace",
      targetId: workspaceId,
      workspaceId,
      before: { name: workspace.name },
      after: { name: updated.name },
      requestId: actor.requestId,
    });
    return { workspace: updated, profile };
  });
}

export async function changeWorkspaceSlug(
  actor: M01Actor,
  workspaceId: string,
  rawSlug: unknown,
  now = new Date(),
) {
  requireTeacher(actor);
  const slug = workspaceSlugSchema.parse(rawSlug);
  return tenantTransaction(actor, workspaceId, async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, ownerId: actor.id },
    });
    if (!workspace)
      throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
    if (
      workspace.slugChangedAt &&
      workspace.slugChangedAt > addDays(now, -M01_LIMITS.slugChangeCooldownDays)
    )
      throw new DomainError("SLUG_CHANGE_COOLDOWN", undefined, 409);
    const conflict = await tx.workspace.findUnique({
      where: { slug },
      select: { id: true },
    });
    const reserved = await tx.workspaceSlugHistory.findUnique({
      where: { slug },
      select: { validUntil: true },
    });
    if (conflict || (reserved && reserved.validUntil > now))
      throw new DomainError("SLUG_ALREADY_EXISTS", undefined, 409);
    await tx.workspaceSlugHistory.create({
      data: {
        workspaceId,
        slug: workspace.slug,
        validUntil: addDays(now, M01_LIMITS.slugRedirectDays),
      },
    });
    const updated = await tx.workspace.update({
      where: { id: workspaceId },
      data: { slug, slugChangedAt: now },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "workspace.slug.changed",
      targetType: "Workspace",
      targetId: workspaceId,
      workspaceId,
      before: { slug: workspace.slug },
      after: { slug },
      requestId: actor.requestId,
    });
    return updated;
  });
}

export async function updateWorkspaceQuota(actor: M01Actor, rawInput: unknown) {
  requireAdmin(actor);
  const input = quotaChangeSchema.parse(rawInput);
  return actorTransaction(actor, async (tx) => {
    const current = await tx.workspaceLimit.findUnique({
      where: { workspaceId: input.workspaceId },
    });
    if (!current) throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);
    assertExpectedVersion(current.version, input.expectedVersion);
    const updated = await tx.workspaceLimit.update({
      where: { workspaceId: input.workspaceId },
      data: { storageBytes: input.storageBytes, version: { increment: 1 } },
    });
    const usage = await tx.workspaceUsage.findUnique({
      where: { workspaceId: input.workspaceId },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "workspace.quota.updated",
      targetType: "WorkspaceLimit",
      targetId: input.workspaceId,
      workspaceId: input.workspaceId,
      before: {
        storageBytes: current.storageBytes.toString(),
        version: current.version,
      },
      after: {
        storageBytes: updated.storageBytes.toString(),
        version: updated.version,
      },
      reason: input.reason,
      requestId: actor.requestId,
    });
    return {
      ...updated,
      overLimit: Boolean(
        usage && usage.readyBytes + usage.reservedBytes > updated.storageBytes,
      ),
    };
  });
}

export async function requestWorkspaceClosure(
  actor: M01Actor,
  workspaceId: string,
  reason: string,
  now = new Date(),
) {
  requireTeacher(actor);
  if (reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return tenantTransaction(actor, workspaceId, async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, ownerId: actor.id, status: "ACTIVE" },
    });
    if (!workspace)
      throw new DomainError("WORKSPACE_NOT_CLOSABLE", undefined, 409);
    const updated = await tx.workspace.update({
      where: { id: workspaceId },
      data: {
        status: "CLOSURE_PENDING",
        closureRequestedAt: now,
        closureEffectiveAt: addDays(now, 90),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "workspace.closure.requested",
      targetType: "Workspace",
      targetId: workspaceId,
      workspaceId,
      before: { status: workspace.status },
      after: {
        status: updated.status,
        closureEffectiveAt: updated.closureEffectiveAt?.toISOString(),
      },
      reason: reason.trim(),
      requestId: actor.requestId,
    });
    return updated;
  });
}

export async function cancelWorkspaceClosure(
  actor: M01Actor,
  workspaceId: string,
) {
  requireTeacher(actor);
  return tenantTransaction(actor, workspaceId, async (tx) => {
    const workspace = await tx.workspace.findFirst({
      where: { id: workspaceId, ownerId: actor.id, status: "CLOSURE_PENDING" },
    });
    if (!workspace)
      throw new DomainError("WORKSPACE_CLOSURE_NOT_PENDING", undefined, 409);
    const updated = await tx.workspace.update({
      where: { id: workspaceId },
      data: {
        status: "ACTIVE",
        closureRequestedAt: null,
        closureEffectiveAt: null,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "workspace.closure.cancelled",
      targetType: "Workspace",
      targetId: workspaceId,
      workspaceId,
      before: { status: workspace.status },
      after: { status: updated.status },
      requestId: actor.requestId,
    });
    return updated;
  });
}
