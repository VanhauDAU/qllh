/**
 * Mã hóa trường nhạy cảm (link học online, liên hệ người giám hộ) bằng
 * AES-256-GCM, khóa `DATA_ENCRYPTION_KEY` (base64, 32 byte) chỉ có ở
 * backend/.env. Định dạng: iv(12) | tag(16) | ciphertext. keyVersion lưu
 * riêng để xoay khóa sau này.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const DATA_KEY_VERSION = 1;

function dataKey() {
  const raw = process.env.DATA_ENCRYPTION_KEY;
  const key = raw ? Buffer.from(raw, "base64") : Buffer.alloc(0);
  if (key.length !== 32) throw new Error("DATA_ENCRYPTION_KEY_INVALID");
  return key;
}

export function encryptField(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return {
    cipher: new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), body])),
    keyVersion: DATA_KEY_VERSION,
  };
}

export function decryptField(value: Uint8Array) {
  const data = Buffer.from(value);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    dataKey(),
    data.subarray(0, 12),
  );
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    decipher.update(data.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
