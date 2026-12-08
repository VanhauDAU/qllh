import { z } from "zod";
import { PgBoss } from "pg-boss";
import nodemailer from "nodemailer";
import pino from "pino";
import {
  S3Client,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
export * from "./m01/index";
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
export const storage = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY ?? "",
    secretAccessKey: process.env.S3_SECRET_KEY ?? "",
  },
});
export const bucket = process.env.S3_BUCKET ?? "qllh-private";
export async function ensureBucket() {
  try {
    await storage.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (err) {
    if (
      (err as { $metadata?: { httpStatusCode: number } }).$metadata
        ?.httpStatusCode !== 404
    )
      throw err;
    await storage.send(new CreateBucketCommand({ Bucket: bucket }));
  }
}
export async function storageReady() {
  await storage.send(new HeadBucketCommand({ Bucket: bucket }));
}
