import { actorTransaction } from "@qllh/database";
import {
  DomainError,
  profileInputSchema,
  teacherPublicProfileDraftSchema,
} from "@qllh/domain";
import { type M01Actor, writeAudit } from "./shared";

export async function getOwnProfile(actor: M01Actor) {
  return actorTransaction(actor, (tx) =>
    tx.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        phoneE164: true,
        role: true,
        status: true,
        image: true,
        createdAt: true,
        profile: true,
      },
    }),
  );
}

export async function updateOwnProfile(actor: M01Actor, rawInput: unknown) {
  const input = profileInputSchema.parse(rawInput);
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({ where: { id: actor.id } });
    if (!user || user.status === "DELETED")
      throw new DomainError("USER_NOT_FOUND", undefined, 404);
    const updatedUser = await tx.user.update({
      where: { id: actor.id },
      data: { name: input.name, phoneE164: input.phoneE164 },
    });
    const profile = await tx.userProfile.upsert({
      where: { userId: actor.id },
      create: {
        userId: actor.id,
        chineseName: input.chineseName,
        birthDate: input.birthDate
          ? new Date(`${input.birthDate}T00:00:00Z`)
          : null,
        bio: input.bio,
        locale: input.locale,
        timezone: input.timezone,
        theme: input.theme,
      },
      update: {
        chineseName: input.chineseName,
        birthDate: input.birthDate
          ? new Date(`${input.birthDate}T00:00:00Z`)
          : null,
        bio: input.bio,
        locale: input.locale,
        timezone: input.timezone,
        theme: input.theme,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "profile.identity.updated",
      targetType: "User",
      targetId: actor.id,
      before: { name: user.name, phoneE164: user.phoneE164 },
      after: { name: updatedUser.name, phoneE164: updatedUser.phoneE164 },
      requestId: actor.requestId,
    });
    return { user: updatedUser, profile };
  });
}

export async function listOwnSessions(actor: M01Actor) {
  const sessions = await actorTransaction(actor, (tx) =>
    tx.session.findMany({
      where: { userId: actor.id, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        createdAt: true,
        updatedAt: true,
        expiresAt: true,
        ipAddress: true,
        userAgent: true,
        lastActivityAt: true,
      },
      orderBy: { lastActivityAt: "desc" },
    }),
  );
  return sessions.map((session) => ({
    ...session,
    ...summarizeUserAgent(session.userAgent),
  }));
}

/** Tóm tắt user-agent thành loại thiết bị, trình duyệt, hệ điều hành để hiển thị. */
export function summarizeUserAgent(userAgent: string | null) {
  if (!userAgent)
    return {
      device: "Unknown",
      browser: "Unknown",
      operatingSystem: "Unknown",
    };
  const browser = userAgent.includes("Edg/")
    ? "Edge"
    : userAgent.includes("Chrome/")
      ? "Chrome"
      : userAgent.includes("Firefox/")
        ? "Firefox"
        : userAgent.includes("Safari/")
          ? "Safari"
          : "Other";
  const operatingSystem = userAgent.includes("Android")
    ? "Android"
    : /iPhone|iPad/.test(userAgent)
      ? "iOS/iPadOS"
      : userAgent.includes("Windows")
        ? "Windows"
        : userAgent.includes("Mac OS")
          ? "macOS"
          : userAgent.includes("Linux")
            ? "Linux"
            : "Other";
  const device = /Mobile|Android|iPhone/.test(userAgent)
    ? "Mobile"
    : /iPad|Tablet/.test(userAgent)
      ? "Tablet"
      : "Desktop";
  return { device, browser, operatingSystem };
}

export async function revokeOwnSession(actor: M01Actor, sessionId: string) {
  return actorTransaction(actor, async (tx) => {
    const result = await tx.session.deleteMany({
      where: { id: sessionId, userId: actor.id },
    });
    if (result.count === 0)
      throw new DomainError("SESSION_NOT_FOUND", undefined, 404);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "session.revoked",
      targetType: "Session",
      targetId: sessionId,
      requestId: actor.requestId,
    });
    return { revoked: true };
  });
}

export async function getTeacherPublicProfileDraft(actor: M01Actor) {
  if (actor.role !== "TEACHER")
    throw new DomainError("FORBIDDEN", undefined, 403);
  return actorTransaction(actor, (tx) =>
    tx.teacherPublicProfileDraft.findUnique({ where: { userId: actor.id } }),
  );
}

export async function updateTeacherPublicProfileDraft(
  actor: M01Actor,
  rawInput: unknown,
) {
  if (actor.role !== "TEACHER")
    throw new DomainError("FORBIDDEN", undefined, 403);
  const input = teacherPublicProfileDraftSchema.parse(rawInput);
  return actorTransaction(actor, async (tx) => {
    const draft = await tx.teacherPublicProfileDraft.upsert({
      where: { userId: actor.id },
      create: { userId: actor.id, ...input },
      update: input,
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "teacher.public-profile-draft.updated",
      targetType: "TeacherPublicProfileDraft",
      targetId: actor.id,
      after: { saved: true, published: false },
      requestId: actor.requestId,
    });
    return draft;
  });
}

export async function exportOwnData(actor: M01Actor) {
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        emailVerified: true,
        phoneE164: true,
        role: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        profile: true,
        accounts: {
          select: { providerId: true, accountId: true, createdAt: true },
        },
        sessions: {
          select: {
            id: true,
            createdAt: true,
            updatedAt: true,
            expiresAt: true,
            userAgent: true,
          },
        },
        deletionRequests: true,
      },
    });
    const workspace =
      actor.role === "TEACHER"
        ? await tx.workspace.findFirst({
            where: { ownerId: actor.id },
            include: {
              profile: true,
              limits: true,
              usage: true,
              slugHistory: true,
            },
          })
        : null;
    const referrals =
      actor.role === "TEACHER"
        ? await tx.teacherReferral.findMany({
            where: { referrerUserId: actor.id },
          })
        : [];
    return {
      schemaVersion: 1,
      exportedAt: new Date(),
      user,
      workspace,
      referrals,
    };
  });
}
