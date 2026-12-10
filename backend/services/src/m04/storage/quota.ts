/**
 * Quota workspace (thiết kế 8.1 bước 2, 8.5). Mọi thay đổi bộ đếm là UPDATE
 * có điều kiện trên một hàng `WorkspaceUsage`, nên hai lượt tải lên sát quota
 * chạy nối tiếp và chỉ lượt còn đủ chỗ mới qua (AT-019). Dự trữ chốt/giải
 * phóng đúng một lần nhờ UPDATE có điều kiện trạng thái `RESERVED`.
 */
import type { MediaPurpose } from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import { createId } from "../../m01/shared";
import { M04_EVENTS, m04Error } from "../shared";

type Tx = Prisma.TransactionClient;

export const QUOTA_THRESHOLDS = [80, 90, 100] as const;

/** Cột nhóm byte theo mục đích (thiết kế 5.1). */
export function usageBucket(purpose: MediaPurpose) {
  switch (purpose) {
    case "DOCUMENT_FILE":
    case "DOCUMENT_THUMB":
      return "documentBytes" as const;
    case "JOURNAL_IMAGE":
      return "journalBytes" as const;
    case "SUBMISSION_FILE":
      return "submissionBytes" as const;
    default:
      return "mediaBytes" as const;
  }
}

export async function readUsage(tx: Tx, workspaceId: string) {
  const [row] = await tx.$queryRaw<
    Array<{
      readyBytes: bigint;
      reservedBytes: bigint;
      limitBytes: bigint;
      documentBytes: bigint;
      journalBytes: bigint;
      mediaBytes: bigint;
    }>
  >`
    SELECT u."readyBytes", u."reservedBytes", l."storageBytes" AS "limitBytes",
      u."documentBytes", u."journalBytes", u."mediaBytes"
    FROM "WorkspaceUsage" u JOIN "WorkspaceLimit" l ON l."workspaceId" = u."workspaceId"
    WHERE u."workspaceId" = ${workspaceId}`;
  return row ?? null;
}

/** Giữ chỗ `bytes`; hết chỗ thì `QUOTA_EXCEEDED` kèm đã dùng/đang giữ/giới hạn. */
export async function reserveBytes(tx: Tx, workspaceId: string, bytes: bigint) {
  const count = await tx.$executeRaw`
    UPDATE "WorkspaceUsage" u
    SET "reservedBytes" = u."reservedBytes" + ${bytes}, "updatedAt" = clock_timestamp()
    FROM "WorkspaceLimit" l
    WHERE u."workspaceId" = ${workspaceId} AND l."workspaceId" = u."workspaceId"
      AND u."readyBytes" + u."reservedBytes" + ${bytes} <= l."storageBytes"`;
  if (count) return;
  const usage = await readUsage(tx, workspaceId);
  throw m04Error("QUOTA_EXCEEDED", {
    usedBytes: Number(usage?.readyBytes ?? 0n),
    reservedBytes: Number(usage?.reservedBytes ?? 0n),
    limitBytes: Number(usage?.limitBytes ?? 0n),
    requestedBytes: Number(bytes),
  });
}

/** Giải phóng dự trữ của đối tượng (đúng một lần). Trả số byte đã trả lại. */
export async function releaseReservation(
  tx: Tx,
  workspaceId: string,
  assetId: string,
) {
  const [row] = await tx.$queryRaw<Array<{ bytes: bigint }>>`
    UPDATE "UploadReservation"
    SET status = 'RELEASED', "releasedAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
    WHERE "workspaceId" = ${workspaceId} AND "assetId" = ${assetId} AND status = 'RESERVED'
    RETURNING bytes`;
  if (!row) return 0n;
  await tx.$executeRaw`
    UPDATE "WorkspaceUsage"
    SET "reservedBytes" = GREATEST(0, "reservedBytes" - ${row.bytes}), "updatedAt" = clock_timestamp()
    WHERE "workspaceId" = ${workspaceId}`;
  return row.bytes;
}

/**
 * Chốt dự trữ khi đối tượng `READY`: trả chỗ giữ, cộng byte thật vào
 * `readyBytes` và nhóm; vừa vượt ngưỡng 80/90/100% thì ghi outbox.
 * Đối tượng không có dự trữ (ảnh thu nhỏ đã giữ chỗ cùng bản gốc) chỉ cộng.
 */
export async function settleBytes(
  tx: Tx,
  input: {
    workspaceId: string;
    assetId: string;
    purpose: MediaPurpose;
    bytes: bigint;
  },
) {
  const [reservation] = await tx.$queryRaw<Array<{ bytes: bigint }>>`
    UPDATE "UploadReservation"
    SET status = 'SETTLED', "settledAt" = clock_timestamp(), "updatedAt" = clock_timestamp()
    WHERE "workspaceId" = ${input.workspaceId} AND "assetId" = ${input.assetId} AND status = 'RESERVED'
    RETURNING bytes`;
  const before = await readUsage(tx, input.workspaceId);
  const bucket = usageBucket(input.purpose);
  await tx.workspaceUsage.update({
    where: { workspaceId: input.workspaceId },
    data: {
      reservedBytes: { decrement: reservation?.bytes ?? 0n },
      readyBytes: { increment: input.bytes },
      [bucket]: { increment: input.bytes },
    },
  });
  // Không âm khi bộ đếm đã lệch (đối soát hằng ngày sẽ sửa).
  await tx.$executeRaw`
    UPDATE "WorkspaceUsage" SET "reservedBytes" = GREATEST(0, "reservedBytes")
    WHERE "workspaceId" = ${input.workspaceId} AND "reservedBytes" < 0`;
  if (before) await emitThresholds(tx, input.workspaceId, before, input.bytes);
}

/** Trừ byte khi xóa vật lý (thiết kế 8.6). */
export async function subtractBytes(
  tx: Tx,
  input: { workspaceId: string; purpose: MediaPurpose; bytes: bigint },
) {
  const bucket = usageBucket(input.purpose);
  await tx.$executeRawUnsafe(
    `UPDATE "WorkspaceUsage"
     SET "readyBytes" = GREATEST(0, "readyBytes" - $2), "${bucket}" = GREATEST(0, "${bucket}" - $2),
         "updatedAt" = clock_timestamp()
     WHERE "workspaceId" = $1`,
    input.workspaceId,
    input.bytes,
  );
}

/** Phần trăm đã dùng (làm tròn xuống). */
export function usedPercent(usedBytes: bigint, limitBytes: bigint) {
  if (limitBytes <= 0n) return 100;
  return Number((usedBytes * 100n) / limitBytes);
}

/** Các ngưỡng vừa vượt khi `used` tăng từ `before` lên `after`. */
export function crossedThresholds(
  beforeBytes: bigint,
  afterBytes: bigint,
  limitBytes: bigint,
) {
  const before = usedPercent(beforeBytes, limitBytes);
  const after = usedPercent(afterBytes, limitBytes);
  return QUOTA_THRESHOLDS.filter((t) => before < t && after >= t);
}

async function emitThresholds(
  tx: Tx,
  workspaceId: string,
  before: { readyBytes: bigint; limitBytes: bigint },
  added: bigint,
) {
  const crossed = crossedThresholds(
    before.readyBytes,
    before.readyBytes + added,
    before.limitBytes,
  );
  if (!crossed.length) return;
  const [{ cycle }] = await tx.$queryRaw<Array<{ cycle: string }>>`
    SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS cycle`;
  // Cùng ngưỡng trong cùng ngày chỉ báo một lần (bỏ qua trùng, không lỗi).
  for (const threshold of crossed)
    await tx.$executeRaw`
      INSERT INTO "OutboxEvent" (id, type, "dedupeKey", payload)
      VALUES (${createId()}, ${M04_EVENTS.quotaThreshold},
        ${`${M04_EVENTS.quotaThreshold}:${workspaceId}:${threshold}:${cycle}`},
        ${JSON.stringify({ workspaceId, threshold, cycle })}::jsonb)
      ON CONFLICT ("dedupeKey") DO NOTHING`;
}

/**
 * Tính quota cho đối tượng dẫn xuất (ảnh thu nhỏ) ngay khi tạo: cộng thẳng
 * `readyBytes` nếu còn chỗ. Hết chỗ → `false` để bỏ qua dẫn xuất, không lỗi.
 */
export async function chargeDerivedBytes(
  tx: Tx,
  input: { workspaceId: string; purpose: MediaPurpose; bytes: bigint },
) {
  const before = await readUsage(tx, input.workspaceId);
  const bucket = usageBucket(input.purpose);
  const count = await tx.$executeRawUnsafe(
    `UPDATE "WorkspaceUsage" u
     SET "readyBytes" = u."readyBytes" + $2, "${bucket}" = u."${bucket}" + $2,
         "updatedAt" = clock_timestamp()
     FROM "WorkspaceLimit" l
     WHERE u."workspaceId" = $1 AND l."workspaceId" = u."workspaceId"
       AND u."readyBytes" + u."reservedBytes" + $2 <= l."storageBytes"`,
    input.workspaceId,
    input.bytes,
  );
  if (!count) return false;
  if (before) await emitThresholds(tx, input.workspaceId, before, input.bytes);
  return true;
}
