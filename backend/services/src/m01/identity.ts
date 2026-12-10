import { db, actorTransaction, type Prisma } from "@qllh/database";
import {
  accountLockSchema,
  DomainError,
  emailSchema,
  M01_LIMITS,
  personNameSchema,
  phoneSchema,
  provisionTeacherSchema,
  teacherReferralSchema,
  roleChangeSchema,
} from "@qllh/domain";
import {
  addDays,
  addSeconds,
  createId,
  emailToken,
  jsonObject,
  randomOpaqueToken,
  requireAdmin,
  requireTeacher,
  sha256,
  type M01Actor,
  uniqueViolation,
  writeAudit,
  writeOutbox,
} from "./shared";

async function workspaceDefaults(
  tx: Prisma.TransactionClient,
  requestedStorage?: bigint,
) {
  const rows = await tx.systemSettingOverride.findMany({
    where: {
      scope: "SYSTEM",
      scopeId: null,
      key: {
        in: [
          "workspace.default_storage_bytes",
          "workspace.default_course_limit",
          "workspace.default_class_limit",
          "workspace.default_student_limit",
        ],
      },
    },
    select: { key: true, value: true },
  });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const numeric = (key: string, fallback: number) => {
    const value = values.get(key);
    const parsed = Number(
      typeof value === "string" || typeof value === "number" ? value : fallback,
    );
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const storageValue = values.get("workspace.default_storage_bytes");
  return {
    storageBytes:
      requestedStorage ??
      (typeof storageValue === "string" || typeof storageValue === "number"
        ? BigInt(storageValue)
        : M01_LIMITS.workspaceStorageBytes),
    courseLimit: numeric("workspace.default_course_limit", 100),
    classLimit: numeric("workspace.default_class_limit", 50),
    activeStudentLimit: numeric("workspace.default_student_limit", 500),
  };
}

async function activationExpiresAt(tx: Prisma.TransactionClient, now: Date) {
  const setting = await tx.systemSettingOverride.findFirst({
    where: { key: "auth.activation_hours", scope: "SYSTEM", scopeId: null },
    select: { value: true },
  });
  const hours = Number(
    typeof setting?.value === "string" || typeof setting?.value === "number"
      ? setting.value
      : 72,
  );
  return addSeconds(
    now,
    Number.isFinite(hours) ? hours * 60 * 60 : M01_LIMITS.activationSeconds,
  );
}

export async function bootstrapAdmin(
  rawInput: { name: unknown; email: unknown; phone: unknown },
  requestId: string,
  now = new Date(),
) {
  const name = personNameSchema.parse(rawInput.name);
  const email = emailSchema.parse(rawInput.email);
  const phoneE164 = phoneSchema.parse(rawInput.phone);
  const userId = createId();
  const tokenHash = sha256(
    emailToken("identity.admin.activation.requested", userId, 1),
  );
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findFirst({
      where: { role: "ADMIN", status: { not: "DELETED" } },
      select: { id: true },
    });
    if (admin) throw new DomainError("ADMIN_ALREADY_EXISTS", undefined, 409);
    const duplicate = await tx.user.findUnique({ where: { email } });
    if (duplicate)
      throw new DomainError("EMAIL_ALREADY_EXISTS", undefined, 409);
    await tx.user.create({
      data: {
        id: userId,
        name,
        email,
        phoneE164,
        role: "ADMIN",
        status: "PENDING_ACTIVATION",
      },
    });
    await tx.verification.create({
      data: {
        id: createId(),
        identifier: `admin-activation:${userId}`,
        value: tokenHash,
        expiresAt: addSeconds(now, M01_LIMITS.activationSeconds),
      },
    });
    await writeAudit(tx, {
      action: "admin.bootstrapped",
      targetType: "User",
      targetId: userId,
      after: { role: "ADMIN", status: "PENDING_ACTIVATION" },
      reason: "One-time operator bootstrap",
      requestId,
    });
    await writeOutbox(tx, {
      type: "identity.admin.activation.requested",
      dedupeKey: `admin-activation:${userId}:1`,
      payload: { userId, email, name, tokenVersion: 1 },
    });
    return { userId, email };
  });
}

export async function activateAdminWithHash(input: {
  token: string;
  passwordHash: string;
  locale: "vi" | "en" | "zh-CN";
  timezone: string;
  requestId: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const tokenHash = sha256(input.token);
  return db.$transaction(async (tx) => {
    const grant = await tx.verification.findFirst({
      where: {
        identifier: { startsWith: "admin-activation:" },
        value: tokenHash,
        expiresAt: { gt: now },
      },
    });
    if (!grant)
      throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
    const userId = grant.identifier.slice("admin-activation:".length);
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.role !== "ADMIN" || user.status !== "PENDING_ACTIVATION")
      throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
    await tx.$executeRaw`SELECT
      set_config('app.user_id', ${userId}, true),
      set_config('app.actor_role', 'ADMIN', true),
      set_config('app.workspace_id', '', true),
      set_config('app.request_id', ${input.requestId}, true)`;
    await tx.account.create({
      data: {
        id: createId(),
        accountId: userId,
        providerId: "credential",
        userId,
        password: input.passwordHash,
      },
    });
    await tx.user.update({
      where: { id: userId },
      data: { emailVerified: true, status: "ACTIVE" },
    });
    await tx.userProfile.create({
      data: { userId, locale: input.locale, timezone: input.timezone },
    });
    await tx.verification.delete({ where: { id: grant.id } });
    await writeAudit(tx, {
      actorId: userId,
      action: "admin.activated",
      targetType: "User",
      targetId: userId,
      before: { status: user.status },
      after: { status: "ACTIVE", twoFactorEnabled: false },
      requestId: input.requestId,
    });
    return { userId, requiresTwoFactorSetup: true };
  });
}

export async function provisionTeacher(
  actor: M01Actor,
  rawInput: unknown,
  now = new Date(),
) {
  requireAdmin(actor);
  const requestedStorage =
    rawInput &&
    typeof rawInput === "object" &&
    "storageBytes" in rawInput &&
    (rawInput as { storageBytes?: unknown }).storageBytes !== undefined
      ? provisionTeacherSchema.shape.storageBytes.parse(
          (rawInput as { storageBytes: unknown }).storageBytes,
        )
      : undefined;
  const input = provisionTeacherSchema.parse(rawInput);
  const userId = createId();
  const provisioningId = createId();
  const tokenHash = sha256(
    emailToken("identity.teacher.activation.requested", provisioningId, 1),
  );
  const workspaceId = createId();

  const result = await actorTransaction(actor, async (tx) => {
    const defaults = await workspaceDefaults(tx, requestedStorage);
    const expiresAt = await activationExpiresAt(tx, now);
    const existing = await tx.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) throw new DomainError("EMAIL_ALREADY_EXISTS", undefined, 409);

    const slugConflict = await tx.workspace.findUnique({
      where: { slug: input.workspaceSlug },
      select: { id: true },
    });
    const reservedSlug = await tx.workspaceSlugHistory.findFirst({
      where: { slug: input.workspaceSlug, validUntil: { gt: now } },
      select: { id: true },
    });
    if (slugConflict || reservedSlug)
      throw new DomainError("SLUG_ALREADY_EXISTS", undefined, 409);

    await tx.user.create({
      data: {
        id: userId,
        name: input.name,
        email: input.email,
        phoneE164: input.phoneE164,
        role: "TEACHER",
        status: "PENDING_ACTIVATION",
      },
    });
    await tx.workspace.create({
      data: {
        id: workspaceId,
        ownerId: userId,
        name: input.workspaceName,
        slug: input.workspaceSlug,
      },
    });
    await tx.workspaceLimit.create({
      data: { workspaceId, ...defaults },
    });
    await tx.workspaceUsage.create({ data: { workspaceId } });
    await tx.teacherProvisioning.create({
      data: {
        id: provisioningId,
        userId,
        workspaceId,
        tokenHash,
        expiresAt,
        createdById: actor.id,
        status: "SENT",
        sentAt: now,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.provisioned",
      targetType: "User",
      targetId: userId,
      workspaceId,
      after: { role: "TEACHER", status: "PENDING_ACTIVATION" },
      reason: "Admin provisioned teacher",
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.teacher.activation.requested",
      dedupeKey: `teacher-activation:${provisioningId}:1`,
      payload: {
        provisioningId,
        userId,
        workspaceId,
        email: input.email,
        name: input.name,
        tokenVersion: 1,
        expiresAt: expiresAt.toISOString(),
      },
    });

    return { userId, workspaceId, provisioningId };
  }).catch((error: unknown) => {
    // Hai lời mời đồng thời vượt qua bước kiểm tra: ràng buộc unique quyết định.
    const duplicate = uniqueViolation(error);
    if (duplicate === null) throw error;
    throw new DomainError(
      duplicate.includes("workspace_slug_key")
        ? "SLUG_ALREADY_EXISTS"
        : "EMAIL_ALREADY_EXISTS",
      undefined,
      409,
    );
  });

  return result;
}

export async function activateProvisionedTeacher(input: {
  token: string;
  passwordHash: string;
  phoneE164: string;
  locale: "vi" | "en" | "zh-CN";
  timezone: string;
  requestId: string;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const tokenHash = sha256(input.token);

  return db.$transaction(async (tx) => {
    const provisioning = await tx.teacherProvisioning.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !provisioning ||
      provisioning.status !== "SENT" ||
      provisioning.expiresAt <= now
    )
      throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);

    await tx.$executeRaw`SELECT
      set_config('app.user_id', ${provisioning.userId}, true),
      set_config('app.actor_role', 'TEACHER', true),
      set_config('app.workspace_id', ${provisioning.workspaceId}, true),
      set_config('app.request_id', ${input.requestId}, true)`;

    await tx.account.create({
      data: {
        id: createId(),
        accountId: provisioning.userId,
        providerId: "credential",
        userId: provisioning.userId,
        password: input.passwordHash,
      },
    });
    await tx.user.update({
      where: { id: provisioning.userId },
      data: {
        phoneE164: input.phoneE164,
        emailVerified: true,
        status: "ACTIVE",
      },
    });
    await tx.userProfile.upsert({
      where: { userId: provisioning.userId },
      create: {
        userId: provisioning.userId,
        locale: input.locale,
        timezone: input.timezone,
      },
      update: { locale: input.locale, timezone: input.timezone },
    });
    await tx.teacherProvisioning.update({
      where: { id: provisioning.id },
      data: {
        status: "ACTIVATED",
        activatedAt: now,
        tokenHash: sha256(randomOpaqueToken()),
      },
    });
    await writeAudit(tx, {
      actorId: provisioning.userId,
      action: "teacher.activated",
      targetType: "User",
      targetId: provisioning.userId,
      workspaceId: provisioning.workspaceId,
      before: { status: provisioning.user.status },
      after: { status: "ACTIVE", emailVerified: true },
      requestId: input.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.teacher.activated",
      dedupeKey: `teacher-activated:${provisioning.id}`,
      payload: {
        userId: provisioning.userId,
        workspaceId: provisioning.workspaceId,
        email: provisioning.user.email,
      },
    });

    return {
      userId: provisioning.userId,
      workspaceId: provisioning.workspaceId,
    };
  });
}

export async function createTeacherReferral(
  actor: M01Actor,
  rawInput: unknown,
  now = new Date(),
) {
  requireTeacher(actor);
  const input = teacherReferralSchema.parse(rawInput);
  return actorTransaction(actor, async (tx) => {
    const pendingCount = await tx.teacherReferral.count({
      where: { referrerUserId: actor.id, status: "PENDING" },
    });
    if (pendingCount >= 5)
      throw new DomainError("REFERRAL_PENDING_LIMIT", undefined, 409);
    const duplicate = await tx.teacherReferral.findFirst({
      where: { email: input.email, status: "PENDING" },
      select: { id: true },
    });
    if (duplicate)
      throw new DomainError("REFERRAL_ALREADY_PENDING", undefined, 409);
    const recentRejected = await tx.teacherReferral.findFirst({
      where: {
        email: input.email,
        status: "REJECTED",
        reviewedAt: { gt: addDays(now, -7) },
      },
      select: { id: true },
    });
    if (recentRejected)
      throw new DomainError("REFERRAL_COOLDOWN", undefined, 409);
    const referral = await tx.teacherReferral.create({
      data: { ...input, referrerUserId: actor.id },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.referral.created",
      targetType: "TeacherReferral",
      targetId: referral.id,
      requestId: actor.requestId,
    });
    return referral;
  });
}

export async function listOwnTeacherReferrals(actor: M01Actor) {
  requireTeacher(actor);
  return actorTransaction(actor, (tx) =>
    tx.teacherReferral.findMany({
      where: { referrerUserId: actor.id },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  );
}

export async function listAdminTeacherReferrals(
  actor: M01Actor,
  input: { status?: string } = {},
) {
  requireAdmin(actor);
  const status = (
    ["PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const
  ).find((value) => value === input.status);
  return actorTransaction(actor, (tx) =>
    tx.teacherReferral.findMany({
      where: status ? { status } : undefined,
      select: {
        reviewedAt: true,
        referrer: { select: { name: true, email: true } },
        id: true,
        name: true,
        email: true,
        phoneE164: true,
        workspaceName: true,
        status: true,
        reason: true,
        createdAt: true,
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 100,
    }),
  );
}

export async function reviewTeacherReferral(
  actor: M01Actor,
  input: { referralId: string; decision: "REJECT"; reason: string },
) {
  requireAdmin(actor);
  if (input.reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const referral = await tx.teacherReferral.findUnique({
      where: { id: input.referralId },
    });
    if (!referral || referral.status !== "PENDING")
      throw new DomainError("REFERRAL_NOT_PENDING", undefined, 409);
    const updated = await tx.teacherReferral.update({
      where: { id: referral.id },
      data: {
        status: "REJECTED",
        reason: input.reason.trim(),
        reviewedAt: new Date(),
        reviewedById: actor.id,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.referral.rejected",
      targetType: "TeacherReferral",
      targetId: referral.id,
      before: { status: referral.status },
      after: { status: updated.status },
      reason: updated.reason ?? undefined,
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.teacher.referral.rejected",
      dedupeKey: `teacher-referral-rejected:${referral.id}`,
      payload: {
        referralId: referral.id,
        referrerUserId: referral.referrerUserId,
      },
    });
    return updated;
  });
}

export async function approveTeacherReferral(
  actor: M01Actor,
  rawInput: {
    referralId: unknown;
    workspaceSlug: unknown;
    storageBytes?: unknown;
  },
  now = new Date(),
) {
  requireAdmin(actor);
  const workspaceSlug = provisionTeacherSchema.shape.workspaceSlug.parse(
    rawInput.workspaceSlug,
  );
  const storageBytes =
    rawInput.storageBytes === undefined
      ? undefined
      : provisionTeacherSchema.shape.storageBytes.parse(rawInput.storageBytes);
  return actorTransaction(actor, async (tx) => {
    const defaults = await workspaceDefaults(tx, storageBytes);
    const expiresAt = await activationExpiresAt(tx, now);
    const referral = await tx.teacherReferral.findUnique({
      where: { id: String(rawInput.referralId ?? "") },
    });
    if (!referral || referral.status !== "PENDING")
      throw new DomainError("REFERRAL_NOT_PENDING", undefined, 409);
    if (await tx.user.findUnique({ where: { email: referral.email } }))
      throw new DomainError("EMAIL_ALREADY_EXISTS", undefined, 409);
    if (
      (await tx.workspace.findUnique({ where: { slug: workspaceSlug } })) ||
      (await tx.workspaceSlugHistory.findFirst({
        where: { slug: workspaceSlug, validUntil: { gt: now } },
      }))
    )
      throw new DomainError("SLUG_ALREADY_EXISTS", undefined, 409);
    const userId = createId();
    const workspaceId = createId();
    const provisioningId = createId();
    await tx.user.create({
      data: {
        id: userId,
        name: referral.name,
        email: referral.email,
        phoneE164: referral.phoneE164,
        role: "TEACHER",
      },
    });
    await tx.workspace.create({
      data: {
        id: workspaceId,
        ownerId: userId,
        name: referral.workspaceName,
        slug: workspaceSlug,
      },
    });
    await tx.workspaceLimit.create({ data: { workspaceId, ...defaults } });
    await tx.workspaceUsage.create({ data: { workspaceId } });
    await tx.teacherProvisioning.create({
      data: {
        id: provisioningId,
        userId,
        workspaceId,
        tokenHash: sha256(
          emailToken(
            "identity.teacher.activation.requested",
            provisioningId,
            1,
          ),
        ),
        expiresAt,
        createdById: actor.id,
        status: "SENT",
        sentAt: now,
      },
    });
    await tx.teacherReferral.update({
      where: { id: referral.id },
      data: { status: "APPROVED", reviewedById: actor.id, reviewedAt: now },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.referral.approved",
      targetType: "TeacherReferral",
      targetId: referral.id,
      workspaceId,
      after: { userId, workspaceId, provisioningId },
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.teacher.activation.requested",
      dedupeKey: `teacher-activation:${provisioningId}:1`,
      payload: {
        provisioningId,
        userId,
        workspaceId,
        email: referral.email,
        name: referral.name,
        tokenVersion: 1,
        expiresAt: expiresAt.toISOString(),
      },
    });
    return { referralId: referral.id, userId, workspaceId, provisioningId };
  });
}

export async function manageTeacherProvisioning(
  actor: M01Actor,
  input: { provisioningId: string; action: "RESEND" | "CANCEL" },
  now = new Date(),
) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const provisioning = await tx.teacherProvisioning.findUnique({
      where: { id: input.provisioningId },
      include: { user: true },
    });
    if (!provisioning || provisioning.status === "ACTIVATED")
      throw new DomainError("PROVISIONING_NOT_MANAGEABLE", undefined, 409);
    if (input.action === "CANCEL") {
      await tx.teacherProvisioning.update({
        where: { id: provisioning.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          tokenHash: sha256(randomOpaqueToken()),
        },
      });
      await tx.user.update({
        where: { id: provisioning.userId },
        data: { status: "DELETED" },
      });
      await tx.workspace.update({
        where: { id: provisioning.workspaceId },
        data: { status: "ARCHIVED" },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "teacher.provisioning.cancelled",
        targetType: "TeacherProvisioning",
        targetId: provisioning.id,
        workspaceId: provisioning.workspaceId,
        requestId: actor.requestId,
      });
      return { status: "CANCELLED" as const };
    }
    if (
      provisioning.sentAt &&
      provisioning.sentAt > addSeconds(now, -M01_LIMITS.resendCooldownSeconds)
    )
      throw new DomainError("RESEND_COOLDOWN", undefined, 429);
    const [sentLastHour, sentLastDay] = await Promise.all([
      tx.auditEvent.count({
        where: {
          targetType: "TeacherProvisioning",
          targetId: provisioning.id,
          action: "teacher.provisioning.resent",
          createdAt: { gt: addSeconds(now, -60 * 60) },
        },
      }),
      tx.auditEvent.count({
        where: {
          targetType: "TeacherProvisioning",
          targetId: provisioning.id,
          action: "teacher.provisioning.resent",
          createdAt: { gt: addDays(now, -1) },
        },
      }),
    ]);
    if (
      sentLastHour >= M01_LIMITS.resendPerHour - 1 ||
      sentLastDay >= M01_LIMITS.resendPerDay - 1
    )
      throw new DomainError("RESEND_LIMIT", undefined, 429);
    const version = provisioning.tokenVersion + 1;
    const expiresAt = await activationExpiresAt(tx, now);
    await tx.teacherProvisioning.update({
      where: { id: provisioning.id },
      data: {
        status: "SENT",
        tokenVersion: version,
        tokenHash: sha256(
          emailToken(
            "identity.teacher.activation.requested",
            provisioning.id,
            version,
          ),
        ),
        expiresAt,
        sentAt: now,
      },
    });
    await writeOutbox(tx, {
      type: "identity.teacher.activation.requested",
      dedupeKey: `teacher-activation:${provisioning.id}:${version}`,
      payload: {
        provisioningId: provisioning.id,
        userId: provisioning.userId,
        workspaceId: provisioning.workspaceId,
        email: provisioning.user.email,
        name: provisioning.user.name,
        tokenVersion: version,
        expiresAt: expiresAt.toISOString(),
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.provisioning.resent",
      targetType: "TeacherProvisioning",
      targetId: provisioning.id,
      workspaceId: provisioning.workspaceId,
      after: { tokenVersion: version },
      requestId: actor.requestId,
    });
    return { status: "SENT" as const, tokenVersion: version };
  });
}

export async function lockUser(actor: M01Actor, rawInput: unknown) {
  requireAdmin(actor);
  const input = accountLockSchema.parse(rawInput);
  if (input.userId === actor.id)
    throw new DomainError("ADMIN_SELF_LOCK_FORBIDDEN", undefined, 409);
  return actorTransaction(actor, async (tx) => {
    const target = await tx.user.findUnique({
      where: { id: input.userId },
      include: { workspaces: { select: { id: true, status: true } } },
    });
    if (!target || target.status === "DELETED")
      throw new DomainError("USER_NOT_FOUND", undefined, 404);
    const lock = await tx.accountLock.create({
      data: {
        userId: target.id,
        kind: input.kind,
        reason: input.reason,
        expiresAt: input.expiresAt,
        createdById: actor.id,
        workspaceStatusBeforeLock:
          target.role === "TEACHER" ? target.workspaces[0]?.status : undefined,
      },
    });
    await tx.user.update({
      where: { id: target.id },
      data: { status: "LOCKED" },
    });
    await tx.session.deleteMany({ where: { userId: target.id } });
    if (target.role === "TEACHER")
      await tx.workspace.updateMany({
        where: {
          ownerId: target.id,
          status: { in: ["ACTIVE", "CLOSURE_PENDING"] },
        },
        data: { status: "LOCKED" },
      });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "account.locked",
      targetType: "User",
      targetId: target.id,
      before: { status: target.status },
      after: { status: "LOCKED", lockId: lock.id },
      reason: input.reason,
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.account.locked",
      dedupeKey: `account-locked:${lock.id}`,
      payload: { userId: target.id, email: target.email, lockId: lock.id },
    });
    return { lockId: lock.id, status: "LOCKED" as const };
  });
}

export async function releaseAccountLock(
  actor: M01Actor,
  input: { lockId: string; reason: string },
  now = new Date(),
) {
  requireAdmin(actor);
  if (input.reason.trim().length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const lock = await tx.accountLock.findUnique({
      where: { id: input.lockId },
      include: { user: true },
    });
    if (!lock || lock.releasedAt)
      throw new DomainError("LOCK_NOT_ACTIVE", undefined, 409);
    await tx.accountLock.update({
      where: { id: lock.id },
      data: {
        releasedAt: now,
        releasedById: actor.id,
        releaseReason: input.reason.trim(),
      },
    });
    const remaining = await tx.accountLock.count({
      where: {
        userId: lock.userId,
        releasedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        NOT: { id: lock.id },
      },
    });
    const status = remaining === 0 ? "ACTIVE" : "LOCKED";
    if (remaining === 0) {
      await tx.user.update({ where: { id: lock.userId }, data: { status } });
      if (lock.user.role === "TEACHER") {
        const original = await tx.accountLock.findFirst({
          where: {
            userId: lock.userId,
            workspaceStatusBeforeLock: {
              in: ["ACTIVE", "CLOSURE_PENDING"],
            },
          },
          orderBy: { startsAt: "desc" },
          select: { workspaceStatusBeforeLock: true },
        });
        await tx.workspace.updateMany({
          where: { ownerId: lock.userId, status: "LOCKED" },
          data: { status: original?.workspaceStatusBeforeLock ?? "ACTIVE" },
        });
      }
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "account.lock.released",
      targetType: "AccountLock",
      targetId: lock.id,
      after: { userStatus: status, remainingLocks: remaining },
      reason: input.reason.trim(),
      requestId: actor.requestId,
    });
    if (remaining === 0)
      await writeOutbox(tx, {
        type: "identity.account.unlocked",
        dedupeKey: `account-unlocked:${lock.id}`,
        payload: { userId: lock.userId, email: lock.user.email },
      });
    return { status, remainingLocks: remaining };
  });
}

export async function requestAccountDeletion(
  actor: M01Actor,
  reason?: string,
  now = new Date(),
) {
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: { email: true },
    });
    if (!user) throw new DomainError("USER_NOT_FOUND", undefined, 404);
    const current = await tx.accountDeletionRequest.findFirst({
      where: { userId: actor.id, status: "PENDING" },
    });
    if (current) return current;
    const request = await tx.accountDeletionRequest.create({
      data: {
        userId: actor.id,
        cancelUntil: addDays(now, M01_LIMITS.deletionWaitDays),
        reason: reason?.trim().slice(0, 1000),
      },
    });
    await tx.user.update({
      where: { id: actor.id },
      data: { status: "DELETION_PENDING" },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "account.deletion.requested",
      targetType: "AccountDeletionRequest",
      targetId: request.id,
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.account.deletion.requested",
      dedupeKey: `account-deletion-requested:${request.id}`,
      payload: { userId: actor.id, email: user.email, requestId: request.id },
    });
    return request;
  });
}

export async function cancelAccountDeletion(actor: M01Actor, now = new Date()) {
  return actorTransaction(actor, async (tx) => {
    const request = await tx.accountDeletionRequest.findFirst({
      where: { userId: actor.id, status: "PENDING" },
      orderBy: { requestedAt: "desc" },
    });
    if (!request || request.cancelUntil < now)
      throw new DomainError("DELETION_REQUEST_NOT_CANCELLABLE", undefined, 409);
    const locks = await tx.accountLock.count({
      where: {
        userId: actor.id,
        releasedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    const status = locks ? "LOCKED" : "ACTIVE";
    await tx.accountDeletionRequest.update({
      where: { id: request.id },
      data: { status: "CANCELLED", cancelledAt: now },
    });
    await tx.user.update({ where: { id: actor.id }, data: { status } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "account.deletion.cancelled",
      targetType: "AccountDeletionRequest",
      targetId: request.id,
      after: { userStatus: status },
      requestId: actor.requestId,
    });
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: { email: true },
    });
    if (user)
      await writeOutbox(tx, {
        type: "identity.account.deletion.cancelled",
        dedupeKey: `account-deletion-cancelled:${request.id}`,
        payload: { userId: actor.id, email: user.email, requestId: request.id },
      });
    return { cancelled: true, status };
  });
}

export async function requestRoleChange(
  actor: M01Actor,
  rawInput: unknown,
  now = new Date(),
) {
  requireAdmin(actor);
  const base = roleChangeSchema.parse(rawInput);
  const extra = rawInput as {
    workspaceName?: unknown;
    workspaceSlug?: unknown;
  };
  const roleChangeId = createId();
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: base.userId },
      include: { workspaces: true },
    });
    if (!user || user.role !== base.fromRole)
      throw new DomainError("ROLE_CHANGE_TARGET_INVALID", undefined, 409);
    const blockers: string[] = [];
    let checks: Record<string, unknown> = {};
    if (base.fromRole === "TEACHER") {
      const workspace = user.workspaces[0];
      if (!workspace || workspace.status !== "ARCHIVED")
        blockers.push("WORKSPACE_NOT_ARCHIVED");
      checks = { workspaceId: workspace?.id };
    } else {
      const workspaceName = String(extra.workspaceName ?? "").trim();
      const workspaceSlug = String(extra.workspaceSlug ?? "").trim();
      const parsed = provisionTeacherSchema
        .pick({
          workspaceName: true,
          workspaceSlug: true,
        })
        .safeParse({ workspaceName, workspaceSlug });
      if (!parsed.success) blockers.push("WORKSPACE_DETAILS_REQUIRED");
      else checks = parsed.data;
    }
    if (blockers.length)
      throw new DomainError("ROLE_CHANGE_BLOCKED", undefined, 409, {
        blockers,
      });
    const request = await tx.roleChangeRequest.create({
      data: {
        id: roleChangeId,
        userId: user.id,
        fromRole: base.fromRole,
        toRole: base.toRole,
        status: "AWAITING_USER_CONSENT",
        reason: base.reason,
        checks: jsonObject(checks),
        consentTokenHash: sha256(
          emailToken("identity.role-change.consent.requested", roleChangeId, 1),
        ),
        expiresAt: addDays(now, 7),
        createdById: actor.id,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "role-change.requested",
      targetType: "RoleChangeRequest",
      targetId: request.id,
      before: { role: user.role },
      after: { requestedRole: base.toRole },
      reason: base.reason,
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: "identity.role-change.consent.requested",
      dedupeKey: `role-change-consent:${request.id}`,
      payload: { requestId: request.id, email: user.email, tokenVersion: 1 },
    });
    return { requestId: request.id, status: request.status };
  });
}

export async function executeRoleChangeByToken(
  token: string,
  requestId: string,
  now = new Date(),
) {
  const tokenHash = sha256(token);
  return db
    .$transaction(async (tx) => {
      const request = await tx.roleChangeRequest.findFirst({
        where: {
          consentTokenHash: tokenHash,
          status: "AWAITING_USER_CONSENT",
          expiresAt: { gt: now },
        },
        include: { user: { include: { workspaces: true } } },
      });
      if (!request)
        throw new DomainError("TOKEN_INVALID_OR_EXPIRED", undefined, 400);
      const checks = (request.checks ?? {}) as Record<string, unknown>;
      await tx.$executeRaw`SELECT
      set_config('app.user_id', ${request.userId}, true),
      set_config('app.actor_role', 'ADMIN', true),
      set_config('app.workspace_id', ${String(checks.workspaceId ?? "")}, true),
      set_config('app.request_id', ${requestId}, true)`;
      if (request.fromRole === "TEACHER") {
        const workspace = request.user.workspaces[0];
        if (!workspace || workspace.status !== "ARCHIVED")
          throw new DomainError("ROLE_CHANGE_BLOCKED", undefined, 409, {
            blockers: ["WORKSPACE_NOT_ARCHIVED"],
          });
      } else {
        const workspaceName = String(checks.workspaceName ?? "");
        const workspaceSlug = String(checks.workspaceSlug ?? "");
        const defaults = await workspaceDefaults(tx);
        if (
          (await tx.workspace.findUnique({ where: { slug: workspaceSlug } })) ||
          (await tx.workspaceSlugHistory.findFirst({
            where: { slug: workspaceSlug, validUntil: { gt: now } },
          }))
        )
          throw new DomainError("SLUG_ALREADY_EXISTS", undefined, 409);
        const workspaceId = createId();
        await tx.workspace.create({
          data: {
            id: workspaceId,
            ownerId: request.userId,
            name: workspaceName,
            slug: workspaceSlug,
          },
        });
        await tx.workspaceLimit.create({ data: { workspaceId, ...defaults } });
        await tx.workspaceUsage.create({ data: { workspaceId } });
        // Workspace của giáo viên được resolve qua provisioning trước khi vào
        // tenant RLS; tạo bản ghi đã kích hoạt để vai trò mới dùng được ngay.
        await tx.teacherProvisioning.create({
          data: {
            userId: request.userId,
            workspaceId,
            status: "ACTIVATED",
            tokenHash: sha256(randomOpaqueToken()),
            expiresAt: now,
            activatedAt: now,
            createdById: request.createdById,
          },
        });
      }
      await tx.user.update({
        where: { id: request.userId },
        data: { role: request.toRole, credentialVersion: { increment: 1 } },
      });
      await tx.session.deleteMany({ where: { userId: request.userId } });
      await tx.roleChangeRequest.update({
        where: { id: request.id },
        data: {
          status: "EXECUTED",
          consentedAt: now,
          executedAt: now,
          consentTokenHash: null,
        },
      });
      await writeAudit(tx, {
        actorId: request.userId,
        action: "role-change.executed",
        targetType: "RoleChangeRequest",
        targetId: request.id,
        before: { role: request.fromRole },
        after: { role: request.toRole },
        reason: request.reason,
        requestId,
      });
      return { userId: request.userId, role: request.toRole };
    })
    .catch((error: unknown) => {
      // Slug bị một workspace khác chiếm đồng thời: toàn bộ giao dịch đã rollback.
      if (uniqueViolation(error)?.includes("workspace_slug_key"))
        throw new DomainError("SLUG_ALREADY_EXISTS", undefined, 409);
      throw error;
    });
}

export async function runM01LifecycleSweep(now = new Date()) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT
      set_config('app.user_id', '', true),
      set_config('app.actor_role', 'ADMIN', true),
      set_config('app.workspace_id', '', true),
      set_config('app.request_id', 'm01-lifecycle-sweep', true)`;
    const expiredProvisionings = await tx.teacherProvisioning.updateMany({
      where: {
        status: { in: ["PENDING", "SENT"] },
        expiresAt: { lte: now },
      },
      data: { status: "EXPIRED" },
    });
    const archivedWorkspaces = await tx.workspace.updateMany({
      where: {
        status: "CLOSURE_PENDING",
        closureEffectiveAt: { lte: now },
      },
      data: { status: "ARCHIVED" },
    });
    const expiredLocks = await tx.accountLock.findMany({
      where: { releasedAt: null, expiresAt: { lte: now } },
      select: { id: true, userId: true },
    });
    for (const lock of expiredLocks) {
      await tx.accountLock.update({
        where: { id: lock.id },
        data: { releasedAt: now, releaseReason: "Expired automatically" },
      });
      await writeAudit(tx, {
        action: "account.lock.expired",
        targetType: "AccountLock",
        targetId: lock.id,
        after: { userId: lock.userId, releasedAt: now.toISOString() },
        reason: "Expired automatically",
        requestId: "m01-lifecycle-sweep",
      });
    }
    const userIds = [...new Set(expiredLocks.map((lock) => lock.userId))];
    let unlockedUsers = 0;
    for (const userId of userIds) {
      const remaining = await tx.accountLock.count({
        where: {
          userId,
          releasedAt: null,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      });
      if (remaining === 0) {
        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { email: true },
        });
        await tx.user.updateMany({
          where: { id: userId, status: "LOCKED" },
          data: { status: "ACTIVE" },
        });
        const original = await tx.accountLock.findFirst({
          where: {
            userId,
            workspaceStatusBeforeLock: { in: ["ACTIVE", "CLOSURE_PENDING"] },
          },
          orderBy: { startsAt: "desc" },
          select: { workspaceStatusBeforeLock: true },
        });
        await tx.workspace.updateMany({
          where: { ownerId: userId, status: "LOCKED" },
          data: { status: original?.workspaceStatusBeforeLock ?? "ACTIVE" },
        });
        unlockedUsers += 1;
        if (user)
          await writeOutbox(tx, {
            type: "identity.account.unlocked",
            dedupeKey: `account-auto-unlocked:${userId}:${now.toISOString()}`,
            payload: { userId, email: user.email },
          });
      }
    }
    return {
      expiredProvisionings: expiredProvisionings.count,
      archivedWorkspaces: archivedWorkspaces.count,
      expiredLocks: expiredLocks.length,
      unlockedUsers,
    };
  });
}
