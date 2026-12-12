/**
 * Token nối bước xem trước với bước xác nhận (D09, EX04, EX50). Ký HMAC bằng
 * BETTER_AUTH_SECRET, hết hạn sau 5 phút, gắn với người dùng, workspace, lớp,
 * thao tác, phiên bản và mã băm nội dung. Token KHÔNG phải quyền: lệnh xác nhận
 * vẫn khóa và kiểm lại mọi điều kiện. Không ghi token vào log.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { PROGRAM_PUBLICATION_LIMITS } from "@qllh/domain";
import { idempotencyRequestHash } from "../../m01/idempotency";
import { m04Error } from "../shared";

function sign(expires: number, binding: unknown) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET is required");
  return createHmac("sha256", secret)
    .update(
      `qllh:program-preview:v1:${expires}:${idempotencyRequestHash(binding)}`,
    )
    .digest();
}

export function issuePreviewToken(binding: unknown, now: Date) {
  const expiresAt = new Date(
    now.getTime() + PROGRAM_PUBLICATION_LIMITS.previewTtlSeconds * 1000,
  );
  const expires = expiresAt.getTime();
  return {
    previewToken: `${expires.toString(36)}.${sign(expires, binding).toString("base64url")}`,
    expiresAt,
  };
}

/** Kiểm hạn trước, để bản xem trước cũ báo "hết hạn" thay vì "không khớp". */
export function assertPreviewFresh(token: string, now: Date) {
  const expires = parseInt(token.split(".")[0] ?? "", 36);
  if (!Number.isFinite(expires)) throw m04Error("PROGRAM_PREVIEW_MISMATCH");
  if (expires <= now.getTime()) throw m04Error("PROGRAM_PREVIEW_EXPIRED");
}

export function assertPreviewMatches(token: string, binding: unknown) {
  const [encoded = "", signature = "", ...rest] = token.split(".");
  const expected = sign(parseInt(encoded, 36), binding);
  const actual = Buffer.from(signature, "base64url");
  if (
    rest.length > 0 ||
    actual.length !== expected.length ||
    !timingSafeEqual(actual, expected)
  )
    throw m04Error("PROGRAM_PREVIEW_MISMATCH");
}
