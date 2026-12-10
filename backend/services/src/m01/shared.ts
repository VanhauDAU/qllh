import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@qllh/database";
import { DomainError, type M01Role } from "@qllh/domain";

export * from "./idempotency";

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

/**
 * Email có link một lần. Mã trong link không lưu ở đâu (outbox, job email,
 * bảng nghiệp vụ): dẫn xuất bằng HMAC từ BETTER_AUTH_SECRET + loại email +
 * id + phiên bản, DB chỉ giữ `sha256(mã)`. Worker tính lại mã lúc gửi.
 * Phiên bản mới (gửi lại) cho mã mới; mã cũ hết khớp hash.
 * Mã lấy 72 bit đầu của HMAC (12 ký tự base64url): ngắn gọn mà vẫn không dò
 * được qua mạng (2^72 khả năng, hết hạn sau vài ngày, dùng một lần). Link đã
 * gửi trước đây (mã 43 ký tự) vẫn dùng được vì DB tra theo hash.
 */
export const EMAIL_TOKEN_SUBJECT = {
  "identity.teacher.activation.requested": "provisioningId",
  "identity.admin.activation.requested": "userId",
  "identity.role-change.consent.requested": "requestId",
} as const;
export type EmailTokenType = keyof typeof EMAIL_TOKEN_SUBJECT;

export function emailToken(
  type: EmailTokenType,
  subjectId: string,
  version: number,
) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new Error("BETTER_AUTH_SECRET is required to derive email tokens");
  return createHmac("sha256", secret)
    .update(`qllh:email-token:v1:${type}:${subjectId}:${version}`)
    .digest()
    .subarray(0, 9)
    .toString("base64url");
}

/** Tham chiếu dựng lại mã từ payload outbox; null nếu không phải email có mã. */
export function emailTokenRef(type: string, payload: unknown) {
  if (!(type in EMAIL_TOKEN_SUBJECT) || !payload || typeof payload !== "object")
    return null;
  const data = payload as Record<string, unknown>;
  const subjectId = data[EMAIL_TOKEN_SUBJECT[type as EmailTokenType]];
  const version = data.tokenVersion;
  if (typeof subjectId !== "string" || !subjectId) return null;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    return null;
  return { type: type as EmailTokenType, subjectId, version };
}

/** Mã trong link của một sự kiện outbox (worker và kiểm thử dùng chung). */
export function emailTokenFromOutbox(type: string, payload: unknown) {
  const ref = emailTokenRef(type, payload);
  return ref ? emailToken(ref.type, ref.subjectId, ref.version) : null;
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

/**
 * Nhận diện vi phạm ràng buộc unique (Prisma P2002) do hai request đồng thời
 * vượt qua bước kiểm tra trước. Trả về meta (chữ thường, có tên ràng buộc như
 * `workspace_slug_key`) để biết cột nào bị trùng, hoặc null nếu không phải P2002.
 */
export function uniqueViolation(error: unknown): string | null {
  if (
    typeof error !== "object" ||
    error === null ||
    !("code" in error) ||
    error.code !== "P2002"
  )
    return null;
  // Chỉ đọc meta (tên ràng buộc/bảng); message của Prisma kèm cả đoạn mã nguồn.
  const meta = "meta" in error ? JSON.stringify(error.meta ?? {}) : "";
  return meta.toLowerCase();
}
