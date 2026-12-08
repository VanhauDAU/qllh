import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@qllh/database";
import { DomainError, type M01Role } from "@qllh/domain";

export type M01Actor = {
  id: string;
  role: M01Role;
  requestId: string;
};

export function requireAdmin(actor: M01Actor) {
  if (actor.role !== "ADMIN")
    throw new DomainError("FORBIDDEN", undefined, 403);
}

export function requireTeacher(actor: M01Actor) {
  if (actor.role !== "TEACHER")
    throw new DomainError("FORBIDDEN", undefined, 403);
}

export function randomOpaqueToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function createId() {
  return randomUUID();
}

export function addSeconds(date: Date, seconds: number) {
  return new Date(date.getTime() + seconds * 1000);
}

export function addDays(date: Date, days: number) {
  return addSeconds(date, days * 24 * 60 * 60);
}

export function jsonObject(value: Record<string, unknown>) {
  return value as Prisma.InputJsonObject;
}

export async function writeAudit(
  tx: Prisma.TransactionClient,
  input: {
    actorId?: string;
    action: string;
    targetType: string;
    targetId?: string;
    workspaceId?: string;
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    reason?: string;
    requestId: string;
  },
) {
  return tx.auditEvent.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      workspaceId: input.workspaceId,
      before: input.before ? jsonObject(input.before) : undefined,
      after: input.after ? jsonObject(input.after) : undefined,
      reason: input.reason,
      requestId: input.requestId,
    },
  });
}

export async function writeOutbox(
  tx: Prisma.TransactionClient,
  input: {
    type: string;
    dedupeKey: string;
    payload: Record<string, unknown>;
  },
) {
  return tx.outboxEvent.create({
    data: {
      type: input.type,
      dedupeKey: input.dedupeKey,
      payload: jsonObject(input.payload),
    },
  });
}

export function assertExpectedVersion(actual: number, expected: number) {
  if (actual !== expected)
    throw new DomainError("STALE_VERSION", undefined, 409, {
      expected,
      actual,
    });
}
