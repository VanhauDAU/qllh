import { portalSubdomains } from "@qllh/domain/server";
import { z } from "zod";
import { PgBoss } from "pg-boss";
import nodemailer from "nodemailer";
import pino from "pino";
import { createStorageClient } from "./storage-presign";
import {
  HeadBucketCommand,
  CreateBucketCommand,
  PutBucketCorsCommand,
} from "@aws-sdk/client-s3";
export * from "./m01/index";
export * from "./m02/index";
export * from "./m03/index";
export * from "./m04/index";
export * from "./m05/index";
export * from "./integrations/index";
export * from "./storage-presign";
export * from "./email/layout";
export * from "./email/policy";
export const logger = pino({
  redact: [
    "password",
    "token",
    "secret",
    "req.headers.cookie",
    "req.headers.authorization",
  ],
  level: process.env.LOG_LEVEL ?? "info",
});
export const mailSchema = z.object({
  to: z.email(),
  subject: z.string().max(200),
  text: z.string().max(10000),
  outboxEventId: z.string().optional(),
  templateKey: z.string().max(100).optional(),
  // Trình bày (khung HTML dựng lúc gửi, xem email/layout.ts).
  workspaceName: z.string().max(200).optional(),
  recipientName: z.string().max(200).optional(),
  actionLabel: z.string().max(120).optional(),
  securityNote: z.boolean().optional(),
  // Email có link một lần: chỉ mang tham chiếu, worker dựng mã lúc gửi.
  tokenRef: z
    .object({
      subjectId: z.string().min(1).max(100),
      version: z.number().int().positive(),
    })
    .optional(),
  // Email chứa mật khẩu tạm (ADR 0009): chỉ tham chiếu, worker giải mã lúc gửi.
  secretRef: z
    .object({
      workspaceId: z.string().min(1).max(100),
      issueId: z.string().min(1).max(100),
    })
    .optional(),
});
export const mailer = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: process.env.SMTP_SECURE === "true",
  ...(process.env.SMTP_USER
    ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
    : {}),
});
export function newQueue() {
  return new PgBoss({
    connectionString: process.env.DATABASE_URL,
    schema: "pgboss",
    migrate: false,
  });
}
let queuePromise: Promise<PgBoss> | undefined;
export function queue() {
  queuePromise ??= (async () => {
    const boss = newQueue();
    boss.on("error", (err) => logger.error({ err }, "queue error"));
    await boss.start();
    return boss;
  })().catch((err) => {
    queuePromise = undefined;
    throw err;
  });
  return queuePromise;
}
export async function enqueueMail(data: unknown) {
  return (await queue()).send("email", mailSchema.parse(data));
}
export const storage = createStorageClient(
  process.env.S3_ENDPOINT ?? "http://localhost:9000",
);
export const bucket = process.env.S3_BUCKET ?? "qllh-private";
/** Lỗi cấu hình kho (bucket/quyền/kết nối) kèm hướng xử lý, không chứa bí mật. */
export class StorageSetupError extends Error {
  override name = "StorageSetupError";
}

function storageStatus(err: unknown) {
  return (err as { $metadata?: { httpStatusCode?: number } }).$metadata
    ?.httpStatusCode;
}

function storageHost() {
  try {
    return new URL(process.env.S3_ENDPOINT ?? "http://localhost:9000").host;
  } catch {
    return "S3_ENDPOINT không hợp lệ";
  }
}

/**
 * Kiểm tra bucket private và CORS cho tải thẳng từ trình duyệt.
 * - RustFS (local/test): tự tạo bucket và đặt CORS.
 * - R2 Standard: bucket tạo sẵn trên Cloudflare; token cần Object Read &
 *   Write. Đặt CORS cần thêm quyền Admin; thiếu quyền thì chỉ cảnh báo để
 *   chủ dự án đặt CORS trên dashboard R2.
 * Bucket thiếu hoặc không truy cập được → `StorageSetupError` (thông điệp rõ).
 */
export async function ensureBucket(): Promise<{ cors: "applied" | "skipped" }> {
  try {
    await storage.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (err) {
    const status = storageStatus(err);
    if (status === 401 || status === 403)
      throw new StorageSetupError(
        `Không có quyền truy cập bucket "${bucket}" tại ${storageHost()} (HTTP ${status}). Kiểm tra S3_ACCESS_KEY/S3_SECRET_KEY và quyền Object Read & Write của token.`,
        { cause: err },
      );
    if (status !== 404)
      throw new StorageSetupError(
        `Không kết nối được kho tại ${storageHost()}${status ? ` (HTTP ${status})` : ""}. Kiểm tra S3_ENDPOINT.`,
        { cause: err },
      );
    try {
      await storage.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch (createErr) {
      throw new StorageSetupError(
        `Bucket "${bucket}" chưa có tại ${storageHost()} và không tạo được (HTTP ${storageStatus(createErr) ?? "?"}). Với R2: tạo bucket trên Cloudflare rồi chạy lại.`,
        { cause: createErr },
      );
    }
  }
  try {
    await ensureBucketCors();
    return { cors: "applied" };
  } catch (err) {
    const status = storageStatus(err);
    if (status !== 401 && status !== 403) throw err;
    logger.warn(
      { bucket, host: storageHost(), status },
      "Không đặt được CORS cho bucket (token thiếu quyền Admin). Đặt CORS trên dashboard R2 theo docs/05-huong-dan/r2-va-gmail.md.",
    );
    return { cors: "skipped" };
  }
}

/**
 * Trình duyệt PUT ảnh thẳng vào kho bằng signed URL (5 phút) nên kho phải cho
 * phép đúng origin của ứng dụng. Bucket vẫn private: CORS không cấp quyền đọc,
 * chỉ cho trình duyệt gửi request đã ký. Origin lấy từ STORAGE_CORS_ORIGINS
 * (phân tách dấu phẩy), mặc định là BETTER_AUTH_URL.
 */
export function storageCorsOrigins() {
  const raw =
    process.env.STORAGE_CORS_ORIGINS?.trim() ||
    process.env.BETTER_AUTH_URL ||
    "http://localhost:3000";
  const domains = portalSubdomains();
  const origins = raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => new URL(value).origin);
  if (domains) origins.push(domains.origin, ...Object.values(domains.portals));
  return [...new Set(origins)];
}

async function ensureBucketCors() {
  await storage.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: storageCorsOrigins(),
            AllowedMethods: ["PUT", "GET", "HEAD"],
            AllowedHeaders: ["content-type"],
            ExposeHeaders: ["etag"],
            MaxAgeSeconds: 600,
          },
        ],
      },
    }),
  );
}
export async function storageReady() {
  await storage.send(new HeadBucketCommand({ Bucket: bucket }));
}
