import { z } from "zod";
import { actorTransaction } from "@qllh/database";
import { DomainError, M01_LIMITS, supportRequestSchema } from "@qllh/domain";
import {
  assertExpectedVersion,
  requireAdmin,
  type M01Actor,
  writeAudit,
  writeOutbox,
} from "./shared";

const settingRegistry = {
  "workspace.default_storage_bytes": z.coerce
    .bigint()
    .min(M01_LIMITS.workspaceStorageBytes)
    .transform(String),
  "workspace.default_course_limit": z.coerce.number().int().min(1).max(1000),
  "workspace.default_class_limit": z.coerce.number().int().min(1).max(500),
  "workspace.default_student_limit": z.coerce.number().int().min(1).max(5000),
  "ui.default_page_size": z.coerce.number().int().min(10).max(100),
  "auth.activation_hours": z.coerce.number().int().min(1).max(168),
} as const;

export type SettingKey = keyof typeof settingRegistry;

export async function getAdminDashboard(actor: M01Actor) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const [users, workspaces, outboxPending, lastBackup] = await Promise.all([
      tx.user.groupBy({ by: ["role", "status"], _count: { _all: true } }),
      tx.workspace.groupBy({ by: ["status"], _count: { _all: true } }),
      tx.outboxEvent.count({ where: { publishedAt: null } }),
      tx.backupRunSummary.findFirst({ orderBy: { startedAt: "desc" } }),
    ]);
    return { users, workspaces, outboxPending, lastBackup };
  });
}

export async function searchTeachers(
  actor: M01Actor,
  input: { query?: string; status?: string; take?: number } = {},
) {
  requireAdmin(actor);
  const take = Math.min(Math.max(input.take ?? 50, 1), 100);
  const query = input.query?.trim();
  const status = [
    "PENDING_ACTIVATION",
    "ACTIVE",
    "LOCKED",
    "DELETION_PENDING",
    "DELETED",
  ].includes(input.status ?? "")
    ? (input.status as
        | "PENDING_ACTIVATION"
        | "ACTIVE"
        | "LOCKED"
        | "DELETION_PENDING"
        | "DELETED")
    : undefined;
  return actorTransaction(actor, (tx) =>
    tx.user.findMany({
      where: {
        role: "TEACHER",
        ...(status ? { status } : {}),
        ...(query
          ? {
              OR: [
                { id: { contains: query } },
                { name: { contains: query, mode: "insensitive" } },
                { email: { contains: query, mode: "insensitive" } },
                { phoneE164: { contains: query } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        phoneE164: true,
        status: true,
        createdAt: true,
        accountLocks: {
          where: { releasedAt: null },
          select: { id: true, kind: true, reason: true, expiresAt: true },
        },
        workspaces: {
          select: {
            id: true,
            name: true,
            slug: true,
            status: true,
            limits: true,
            usage: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take,
    }),
  );
}

export async function emergencyLookupStudent(
  actor: M01Actor,
  input: { email: string; reason: string },
) {
  requireAdmin(actor);
  const email = input.email.trim().toLocaleLowerCase("en-US");
  if (input.reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const student = await tx.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
      },
    });
    if (!student || student.role !== "STUDENT")
      throw new DomainError("USER_NOT_FOUND", undefined, 404);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "admin.student.emergency-lookup",
      targetType: "User",
      targetId: student.id,
      reason: input.reason.trim(),
      requestId: actor.requestId,
    });
    return student;
  });
}

export async function listAuditEvents(
  actor: M01Actor,
  input: { cursor?: Date; take?: number } = {},
) {
  requireAdmin(actor);
  const take = Math.min(Math.max(input.take ?? 50, 1), 100);
  return actorTransaction(actor, (tx) =>
    tx.auditEvent.findMany({
      where: input.cursor ? { createdAt: { lt: input.cursor } } : undefined,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take,
    }),
  );
}

export async function getAdminOperations(actor: M01Actor) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const [settings, maintenance, emailDeliveries, supportRequests, backups] =
      await Promise.all([
        tx.systemSettingOverride.findMany({
          where: { scope: "SYSTEM", scopeId: null },
          orderBy: { key: "asc" },
        }),
        tx.maintenanceState.findUnique({ where: { id: 1 } }),
        tx.emailDelivery.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
        tx.supportRequest.findMany({
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            subject: true,
            status: true,
            requesterId: true,
            createdAt: true,
            attachments: { select: { mediaAssetId: true } },
          },
        }),
        tx.backupRunSummary.findMany({
          orderBy: { startedAt: "desc" },
          take: 20,
        }),
      ]);
    return { settings, maintenance, emailDeliveries, supportRequests, backups };
  });
}

export async function updateSystemSetting(
  actor: M01Actor,
  input: {
    key: string;
    value: unknown;
    reason: string;
    expectedVersion?: number;
  },
) {
  requireAdmin(actor);
  const schema = settingRegistry[input.key as SettingKey];
  if (!schema) throw new DomainError("SETTING_NOT_ALLOWED", undefined, 400);
  if (input.reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  const value = schema.parse(input.value);
  return actorTransaction(actor, async (tx) => {
    const current = await tx.systemSettingOverride.findFirst({
      where: { key: input.key, scope: "SYSTEM", scopeId: null },
    });
    if (current && input.expectedVersion !== undefined)
      assertExpectedVersion(current.version, input.expectedVersion);
    const setting = current
      ? await tx.systemSettingOverride.update({
          where: { id: current.id },
          data: {
            value: value as string | number,
            version: { increment: 1 },
            reason: input.reason.trim(),
            createdById: actor.id,
          },
        })
      : await tx.systemSettingOverride.create({
          data: {
            key: input.key,
            scope: "SYSTEM",
            value: value as string | number,
            reason: input.reason.trim(),
            createdById: actor.id,
          },
        });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "system.setting.updated",
      targetType: "SystemSettingOverride",
      targetId: setting.id,
      before: current
        ? { value: current.value, version: current.version }
        : undefined,
      after: { value, version: setting.version },
      reason: input.reason.trim(),
      requestId: actor.requestId,
    });
    return setting;
  });
}

export async function updateMaintenanceState(
  actor: M01Actor,
  input: {
    mode: "OFF" | "READ_ONLY" | "BLOCK_ALL";
    reason: string;
    message?: Record<string, string>;
    startsAt?: Date;
    endsAt?: Date;
    expectedVersion: number;
  },
) {
  requireAdmin(actor);
  if (input.reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const current = await tx.maintenanceState.findUnique({ where: { id: 1 } });
    if (!current)
      throw new DomainError("MAINTENANCE_STATE_MISSING", undefined, 500);
    assertExpectedVersion(current.version, input.expectedVersion);
    const updated = await tx.maintenanceState.update({
      where: { id: 1 },
      data: {
        mode: input.mode,
        reason: input.reason.trim(),
        message: input.message,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        changedById: actor.id,
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "system.maintenance.updated",
      targetType: "MaintenanceState",
      targetId: "1",
      before: { mode: current.mode, version: current.version },
      after: { mode: updated.mode, version: updated.version },
      reason: input.reason.trim(),
      requestId: actor.requestId,
    });
    return updated;
  });
}

export async function createSupportRequest(actor: M01Actor, rawInput: unknown) {
  const input = supportRequestSchema.parse(rawInput);
  return actorTransaction(actor, async (tx) => {
    if (input.mediaAssetIds.length) {
      const count = await tx.mediaAsset.count({
        where: {
          id: { in: input.mediaAssetIds },
          ownerUserId: actor.id,
          purpose: "SUPPORT_ATTACHMENT",
          status: "READY",
        },
      });
      if (count !== input.mediaAssetIds.length)
        throw new DomainError("SUPPORT_ATTACHMENT_NOT_READY", undefined, 409);
    }
    const request = await tx.supportRequest.create({
      data: {
        requesterId: actor.id,
        subject: input.subject,
        content: input.content,
        attachments: {
          create: input.mediaAssetIds.map((mediaAssetId) => ({ mediaAssetId })),
        },
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "support.request.created",
      targetType: "SupportRequest",
      targetId: request.id,
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "support.request.created",
      dedupeKey: `support-request:${request.id}`,
      payload: { requestId: request.id, requesterId: actor.id },
    });
    return request;
  });
}

export async function listSupportRequests(actor: M01Actor) {
  requireAdmin(actor);
  return actorTransaction(actor, (tx) =>
    tx.supportRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { attachments: true },
    }),
  );
}

export async function createSystemAnnouncement(
  actor: M01Actor,
  input: {
    audience: "ALL" | "ADMIN" | "TEACHER" | "STUDENT";
    content: Record<string, string>;
    startsAt: Date;
    expiresAt: Date;
  },
) {
  requireAdmin(actor);
  if (!["ALL", "ADMIN", "TEACHER", "STUDENT"].includes(input.audience))
    throw new DomainError("INVALID_AUDIENCE", undefined, 400);
  if (input.expiresAt <= input.startsAt)
    throw new DomainError("INVALID_TIME_RANGE", undefined, 400);
  for (const locale of ["vi", "en", "zh-CN"])
    if (!input.content[locale]?.trim())
      throw new DomainError(
        "ANNOUNCEMENT_TRANSLATION_REQUIRED",
        undefined,
        400,
        {
          locale,
        },
      );
  return actorTransaction(actor, async (tx) => {
    const announcement = await tx.systemAnnouncement.create({
      data: {
        audience: input.audience,
        content: input.content,
        startsAt: input.startsAt,
        expiresAt: input.expiresAt,
        createdById: actor.id,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "system.announcement.created",
      targetType: "SystemAnnouncement",
      targetId: announcement.id,
      requestId: actor.requestId,
    });
    return announcement;
  });
}

export async function listActiveAnnouncements(
  actor: M01Actor,
  now = new Date(),
) {
  return actorTransaction(actor, (tx) =>
    tx.systemAnnouncement.findMany({
      where: {
        audience: { in: ["ALL", actor.role] },
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      orderBy: { startsAt: "desc" },
      take: 20,
      select: {
        id: true,
        audience: true,
        content: true,
        startsAt: true,
        expiresAt: true,
      },
    }),
  );
}
