import { createHash } from "node:crypto";
import { Prisma } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import { z } from "zod";

/**
 * Idempotency-Key cho lệnh tạo dễ bị gửi lặp (thiết kế M01 bảng
 * `IdempotencyRecord`; M03 mục 11, race 15.2 mục 10).
 *
 * - Không có key → chạy lệnh như bình thường.
 * - Có key: bản ghi `(actor, operation, key)` còn hạn cùng hash payload → trả
 *   lại kết quả đã lưu, không chạy lại; khác hash → `IDEMPOTENCY_CONFLICT`.
 * - Chưa có: GIỮ key bằng cách ghi bản ghi trước (trong transaction của lệnh),
 *   chạy lệnh, rồi lưu kết quả. Request đồng thời cùng key bị chặn ở unique
 *   index tới khi request trước commit, sau đó nhận unique violation → toàn bộ
 *   transaction rollback, thử lại một lần ngoài transaction và đọc kết quả của
 *   request trước. Không có bản ghi nghiệp vụ thứ hai.
 *
 * Khi có key, kết quả trả về luôn ở dạng JSON (ngày giờ là chuỗi ISO), giống
 * hệt phản hồi HTTP, để lần đầu và lần gửi lại cho cùng một kết quả.
 */

export const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60;

export const idempotencyKeySchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,191}$/, "INVALID_IDEMPOTENCY_KEY");

export type IdempotencyOptions = { idempotencyKey?: string };

export type IdempotencyRequest = {
  actorId: string;
  /** Tên lệnh ổn định, ví dụ `m03.lesson.create` (≤ 100 ký tự). */
  operation: string;
  key?: string;
  /** Payload đã parse (kèm tham số đường dẫn) để băm. */
  payload: unknown;
};

/** Bọc phần việc của lệnh, chạy bên trong transaction của lệnh. */
export type IdempotencyGuard = <R>(
  tx: Prisma.TransactionClient,
  work: () => Promise<R>,
) => Promise<R>;

/** Request cùng key đã giữ chỗ trước và đã commit; thử lại để đọc kết quả. */
class IdempotencyRace extends Error {
  constructor() {
    super("IDEMPOTENCY_RACE");
    this.name = "IdempotencyRace";
  }
}

function stableValue(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stableValue);
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .sort()
      .map((key) => [
        key,
        stableValue((value as Record<string, unknown>)[key]),
      ]),
  );
}

/** JSON với khóa object sắp xếp, bỏ giá trị `undefined` (giống JSON.stringify). */
export function stableJson(value: unknown) {
  return JSON.stringify(stableValue(value)) ?? "null";
}

export function idempotencyRequestHash(payload: unknown) {
  return createHash("sha256").update(stableJson(payload)).digest("hex");
}

function toJson<R>(value: R): R {
  return value === undefined
    ? value
    : (JSON.parse(
        JSON.stringify(value, (_key, item: unknown) =>
          typeof item === "bigint" ? item.toString() : item,
        ),
      ) as R);
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}

/**
 * Chạy lệnh có Idempotency-Key. `execute` mở transaction của lệnh và gọi
 * `guard(tx, work)` cho phần việc ghi; `execute` có thể chạy lại tối đa một lần
 * khi thua race giữ key.
 */
export async function withIdempotency<T>(
  request: IdempotencyRequest,
  execute: (guard: IdempotencyGuard) => Promise<T>,
): Promise<T> {
  if (request.key === undefined) return execute((_tx, work) => work());
  const { key } = z.object({ key: idempotencyKeySchema }).parse({
    key: request.key,
  });
  const actorId = request.actorId;
  const operation = request.operation;
  const requestHash = idempotencyRequestHash(request.payload);
  const guard: IdempotencyGuard = async <R>(
    tx: Prisma.TransactionClient,
    work: () => Promise<R>,
  ) => {
    const now = new Date();
    const existing = await tx.idempotencyRecord.findUnique({
      where: { actorId_operation_key: { actorId, operation, key } },
    });
    if (existing && existing.expiresAt.getTime() > now.getTime()) {
      if (existing.requestHash !== requestHash)
        throw new DomainError("IDEMPOTENCY_CONFLICT", undefined, 409);
      return existing.result as R;
    }
    if (existing)
      await tx.idempotencyRecord.deleteMany({ where: { id: existing.id } });
    let claimed: { id: string };
    try {
      claimed = await tx.idempotencyRecord.create({
        data: {
          actorId,
          operation,
          key,
          requestHash,
          expiresAt: new Date(now.getTime() + IDEMPOTENCY_TTL_SECONDS * 1000),
        },
        select: { id: true },
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new IdempotencyRace();
      throw error;
    }
    const result = toJson(await work());
    await tx.idempotencyRecord.update({
      where: { id: claimed.id },
      data: {
        result:
          result === undefined || result === null
            ? Prisma.JsonNull
            : (result as Prisma.InputJsonValue),
      },
    });
    return result;
  };
  try {
    return await execute(guard);
  } catch (error) {
    if (!(error instanceof IdempotencyRace)) throw error;
  }
  try {
    return await execute(guard);
  } catch (error) {
    if (error instanceof IdempotencyRace)
      throw new DomainError("IDEMPOTENCY_CONFLICT", undefined, 409, {
        reason: "IN_PROGRESS",
      });
    throw error;
  }
}
