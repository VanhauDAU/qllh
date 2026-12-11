/**
 * Vòng đời đối tượng M04 (thiết kế 8.6, 8.7): thùng rác, xóa vĩnh viễn hai
 * pha, dọn tự động và đối soát. Kho tài liệu quyết định *được* xóa hay không
 * (tham chiếu nghiệp vụ); module này chỉ làm phần đối tượng/byte/S3.
 */
import type { Prisma } from "@qllh/database";
import { systemTransaction } from "@qllh/database";
import type { MediaPurpose } from "@qllh/domain";
import { writeAudit, writeOutbox } from "../../m01/shared";
import {
  dbNow,
  M04_EVENTS,
  m04SystemWorkspaceTransaction,
  readM04Settings,
  workspaceIsActive,
} from "../shared";
import { objectHooks } from "./hooks";
import { releaseReservation, subtractBytes, usageBucket } from "./quota";
import { abortMultipart, deleteObject, listKeys } from "./s3";
import { processUploadedObject } from "./verify";

type Tx = Prisma.TransactionClient;
const DAY_MS = 86_400_000;
/** Mục đích do M04 quản lý (bộ đếm theo quy tắc M04). */
const M04_OWNED: MediaPurpose[] = [
  "DOCUMENT_FILE",
  "DOCUMENT_THUMB",
  "JOURNAL_IMAGE",
];
/** Trạng thái còn tính vào `readyBytes` (thiết kế 8.5). */
const COUNTED = ["READY", "TRASHED", "ORPHANED"] as const;

// ---------------------------------------------------------------------------
// Gọi trong transaction của kho tài liệu/nhật ký
// ---------------------------------------------------------------------------

/** `READY → TRASHED` cho đối tượng và dẫn xuất; vẫn tính quota. */
export async function trashObjects(
  tx: Tx,
  workspaceId: string,
  assetIds: string[],
) {
  if (!assetIds.length) return 0;
  const now = await dbNow(tx);
  const result = await tx.mediaAsset.updateMany({
    where: {
      workspaceId,
      status: "READY",
      OR: [{ id: { in: assetIds } }, { parentAssetId: { in: assetIds } }],
    },
    data: { status: "TRASHED", trashedAt: now },
  });
  return result.count;
}

/** `TRASHED → READY` (khôi phục). */
export async function restoreObjects(
  tx: Tx,
  workspaceId: string,
  assetIds: string[],
) {
  if (!assetIds.length) return 0;
  const result = await tx.mediaAsset.updateMany({
    where: {
      workspaceId,
      status: "TRASHED",
      deletedAt: null,
      OR: [{ id: { in: assetIds } }, { parentAssetId: { in: assetIds } }],
    },
    data: { status: "READY", trashedAt: null },
  });
  return result.count;
}

/**
 * Pha 1 của xóa vĩnh viễn: ghi ý định (`deletedAt`) cho đối tượng đã ở thùng
 * rác/mồ côi và dẫn xuất. Pha 2 (`purgeMarkedObjects`) xóa S3 rồi `DELETED`.
 */
export async function markObjectsForPurge(
  tx: Tx,
  workspaceId: string,
  assetIds: string[],
) {
  if (!assetIds.length) return 0;
  const now = await dbNow(tx);
  const result = await tx.mediaAsset.updateMany({
    where: {
      workspaceId,
      deletedAt: null,
      status: { in: ["TRASHED", "ORPHANED", "REJECTED"] },
      OR: [{ id: { in: assetIds } }, { parentAssetId: { in: assetIds } }],
    },
    data: { deletedAt: now },
  });
  return result.count;
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

/** Pha 2: xóa S3 (idempotent) rồi `DELETED` và trừ byte. S3 lỗi → giữ để thử lại. */
export async function purgeMarkedObjects(
  workspaceId: string,
  requestId: string,
  limit = 200,
) {
  const rows = await m04SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    (tx) =>
      tx.mediaAsset.findMany({
        where: {
          workspaceId,
          deletedAt: { not: null },
          status: { not: "DELETED" },
        },
        orderBy: [
          { parentAssetId: { sort: "desc", nulls: "last" } },
          { deletedAt: "asc" },
        ],
        take: limit,
        select: { id: true, objectKey: true, derivedObjectKey: true },
      }),
  );
  let purged = 0;
  for (const row of rows) {
    try {
      await deleteObject(row.objectKey);
      if (row.derivedObjectKey && row.derivedObjectKey !== row.objectKey)
        await deleteObject(row.derivedObjectKey);
    } catch {
      continue;
    }
    const done = await m04SystemWorkspaceTransaction(
      workspaceId,
      requestId,
      async (tx) => {
        const asset = await tx.mediaAsset.findFirst({
          where: { id: row.id, workspaceId, status: { not: "DELETED" } },
          select: { status: true, purpose: true, bytes: true },
        });
        if (!asset) return false;
        await tx.mediaAsset.update({
          where: { id: row.id },
          data: { status: "DELETED" },
        });
        if (
          (COUNTED as readonly string[]).includes(asset.status) &&
          asset.bytes
        )
          await subtractBytes(tx, {
            workspaceId,
            purpose: asset.purpose as MediaPurpose,
            bytes: asset.bytes,
          });
        await writeOutbox(tx, {
          type: M04_EVENTS.objectPurged,
          dedupeKey: `${M04_EVENTS.objectPurged}:${row.id}`,
          payload: { assetId: row.id, workspaceId },
        });
        return true;
      },
    );
    if (done) purged += 1;
  }
  return purged;
}

/** Hủy lượt `PENDING` hết hạn dự trữ (STORAGE-046). */
async function expireReservations(requestId: string, now: Date, limit: number) {
  const expired = await systemTransaction(requestId, (tx) =>
    tx.uploadReservation.findMany({
      where: { status: "RESERVED", expiresAt: { lt: now } },
      take: limit,
      select: { workspaceId: true, assetId: true },
    }),
  );
  let count = 0;
  for (const item of expired) {
    const asset = await m04SystemWorkspaceTransaction(
      item.workspaceId,
      requestId,
      (tx) =>
        tx.mediaAsset.findFirst({
          where: { id: item.assetId, workspaceId: item.workspaceId },
          select: {
            status: true,
            objectKey: true,
            multipartUploadId: true,
            purpose: true,
            createdById: true,
          },
        }),
    );
    if (!asset) continue;
    // Đã hoàn tất tải lên: để bước xác minh chốt dự trữ.
    if (asset.status !== "PENDING" && asset.status !== "DELETED") continue;
    const claimed = await m04SystemWorkspaceTransaction(
      item.workspaceId,
      requestId,
      async (tx) => {
        if (!(await workspaceIsActive(tx, item.workspaceId))) return false;
        const changed = await tx.mediaAsset.updateMany({
          where: {
            id: item.assetId,
            workspaceId: item.workspaceId,
            status: "PENDING",
          },
          data: { status: "DELETED", deletedAt: await dbNow(tx) },
        });
        if (!changed.count) return false;
        if (await releaseReservation(tx, item.workspaceId, item.assetId))
          count += 1;
        if (asset.status === "PENDING")
          await objectHooks(asset.purpose as MediaPurpose).onCancelled?.(tx, {
            workspaceId: item.workspaceId,
            assetId: item.assetId,
            purpose: asset.purpose as MediaPurpose,
            uploaderId: asset.createdById,
            requestId,
          });
        return true;
      },
    );
    if (!claimed) continue;
    if (asset.multipartUploadId)
      await abortMultipart(asset.objectKey, asset.multipartUploadId).catch(
        () => undefined,
      );
    await deleteObject(asset.objectKey).catch(() => undefined);
  }
  return count;
}

/**
 * Quét định kỳ (vài phút): dự trữ hết hạn, `FAILED` đến hạn thử lại,
 * `UPLOADED` bị sót outbox quá 10 phút, xóa đã đánh dấu.
 */
export async function runStorageSweep(requestId: string, limit = 100) {
  const { now, due, marked } = await systemTransaction(
    requestId,
    async (tx) => {
      const now = await dbNow(tx);
      const due = await tx.mediaAsset.findMany({
        where: {
          purpose: { in: M04_OWNED },
          OR: [
            { status: "FAILED", nextAttemptAt: { lte: now } },
            {
              status: "UPLOADED",
              updatedAt: { lt: new Date(now.getTime() - 600_000) },
            },
          ],
        },
        take: limit,
        select: { id: true, workspaceId: true },
      });
      const marked = await tx.mediaAsset.findMany({
        where: {
          deletedAt: { not: null },
          status: { not: "DELETED" },
          purpose: { in: M04_OWNED },
        },
        distinct: ["workspaceId"],
        take: limit,
        select: { workspaceId: true },
      });
      return { now, due, marked };
    },
  );
  const expired = await expireReservations(requestId, now, limit);
  let processed = 0;
  for (const item of due)
    if (item.workspaceId) {
      const result = await processUploadedObject({
        assetId: item.id,
        workspaceId: item.workspaceId,
        requestId,
      });
      if (result.status !== "SKIPPED") processed += 1;
    }
  let purged = 0;
  for (const item of marked)
    if (item.workspaceId)
      purged += await purgeMarkedObjects(item.workspaceId, requestId);
  return { expired, processed, purged };
}

// ---------------------------------------------------------------------------
// Hằng ngày
// ---------------------------------------------------------------------------

/** Ảnh nhật ký không còn trong bản nào quá hạn → `ORPHANED`; `ORPHANED` quá hạn → xóa. */
async function sweepOrphans(workspaceId: string, requestId: string) {
  return m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const now = await dbNow(tx);
    const graceDays = (
      await readM04Settings(tx, ["storage.orphan_grace_days"])
    )["storage.orphan_grace_days"];
    const cutoff = new Date(now.getTime() - graceDays * DAY_MS);
    const orphaned = await tx.$executeRaw`
      UPDATE "MediaAsset" a SET status = 'ORPHANED', "updatedAt" = clock_timestamp()
      FROM "JournalImage" i
      WHERE a."workspaceId" = ${workspaceId} AND i."workspaceId" = a."workspaceId"
        AND i."assetId" = a.id AND a.status = 'READY' AND a.purpose = 'JOURNAL_IMAGE'
        AND i."createdAt" < ${cutoff}
        AND NOT EXISTS (
          SELECT 1 FROM "JournalRevisionImage" r
          WHERE r."workspaceId" = i."workspaceId" AND r."imageId" = i.id)`;
    const stale = await tx.mediaAsset.findMany({
      where: {
        workspaceId,
        status: "ORPHANED",
        deletedAt: null,
        updatedAt: { lt: cutoff },
      },
      select: { id: true },
    });
    const marked = await markObjectsForPurge(
      tx,
      workspaceId,
      stale.map((row) => row.id),
    );
    return { orphaned, marked };
  });
}

type UsageTotals = {
  readyBytes: bigint;
  reservedBytes: bigint;
  documentBytes: bigint;
  journalBytes: bigint;
  mediaBytes: bigint;
  submissionBytes: bigint;
};

/** Tính lại bộ đếm byte từ `MediaAsset`/`UploadReservation`; lệch thì sửa + audit. */
export async function reconcileWorkspaceBytes(
  workspaceId: string,
  requestId: string,
) {
  return m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
    const assets = await tx.mediaAsset.findMany({
      where: { workspaceId, status: { not: "DELETED" } },
      select: { purpose: true, status: true, bytes: true },
    });
    const reserved = await tx.uploadReservation.aggregate({
      where: { workspaceId, status: "RESERVED" },
      _sum: { bytes: true },
    });
    const next: UsageTotals = {
      readyBytes: 0n,
      reservedBytes: reserved._sum.bytes ?? 0n,
      documentBytes: 0n,
      journalBytes: 0n,
      mediaBytes: 0n,
      submissionBytes: 0n,
    };
    for (const asset of assets) {
      const purpose = asset.purpose as MediaPurpose;
      const owned = M04_OWNED.includes(purpose);
      // Ảnh lớp (M02) giữ chỗ không có hàng dự trữ: tính theo trạng thái đang xử lý.
      if (
        !owned &&
        ["PENDING", "UPLOADED", "SCANNING"].includes(asset.status)
      ) {
        next.reservedBytes += asset.bytes ?? 0n;
        continue;
      }
      // M02 trừ byte khi ảnh lớp mồ côi; M04 vẫn tính tới khi xóa (thiết kế 8.5).
      const counted =
        asset.status === "READY" ||
        asset.status === "TRASHED" ||
        (asset.status === "ORPHANED" && owned);
      if (!counted || !asset.bytes) continue;
      next.readyBytes += asset.bytes;
      next[usageBucket(purpose)] += asset.bytes;
    }
    const current = await tx.workspaceUsage.findUnique({
      where: { workspaceId },
      select: {
        readyBytes: true,
        reservedBytes: true,
        documentBytes: true,
        journalBytes: true,
        mediaBytes: true,
        submissionBytes: true,
      },
    });
    if (!current) return { changed: false };
    const keys = Object.keys(next) as Array<keyof UsageTotals>;
    const changed = keys.some((key) => current[key] !== next[key]);
    await tx.workspaceUsage.update({
      where: { workspaceId },
      data: { ...(changed ? next : {}), reconciledAt: await dbNow(tx) },
    });
    if (changed)
      await writeAudit(tx, {
        action: "storage.usage.reconciled",
        targetType: "WorkspaceUsage",
        targetId: workspaceId,
        workspaceId,
        before: Object.fromEntries(
          keys.map((key) => [key, Number(current[key])]),
        ),
        after: Object.fromEntries(keys.map((key) => [key, Number(next[key])])),
        requestId,
      });
    return { changed };
  });
}

/**
 * So object S3 với DB theo prefix workspace. Object không có hàng quá hạn →
 * xóa; hàng `READY` thiếu object → `FAILED` (chờ giáo viên tải lại); sai byte
 * → chỉ báo. Không bao giờ xóa object còn hàng tham chiếu.
 */
export async function compareWorkspaceObjects(
  workspaceId: string,
  requestId: string,
) {
  const { rows, cutoff } = await m04SystemWorkspaceTransaction(
    workspaceId,
    requestId,
    async (tx) => {
      const now = await dbNow(tx);
      const graceDays = (
        await readM04Settings(tx, ["storage.orphan_grace_days"])
      )["storage.orphan_grace_days"];
      const rows = await tx.mediaAsset.findMany({
        where: { workspaceId, purpose: { in: M04_OWNED } },
        select: {
          id: true,
          status: true,
          objectKey: true,
          derivedObjectKey: true,
          bytes: true,
        },
      });
      return { rows, cutoff: new Date(now.getTime() - graceDays * DAY_MS) };
    },
  );
  const known = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    known.set(row.objectKey, row);
    if (row.derivedObjectKey) known.set(row.derivedObjectKey, row);
  }
  const seen = new Set<string>();
  let strayDeleted = 0;
  let strayKept = 0;
  let sizeMismatch = 0;
  for await (const object of listKeys(`ws/${workspaceId}/`)) {
    seen.add(object.key);
    const row = known.get(object.key);
    if (!row || row.status === "DELETED") {
      if (object.lastModified && object.lastModified < cutoff) {
        await deleteObject(object.key).catch(() => undefined);
        strayDeleted += 1;
      } else strayKept += 1;
      continue;
    }
    // Bản `o/` sót lại sau khi đã xác minh (xóa lỗi lúc trước).
    if (
      (row.status === "READY" || row.status === "TRASHED") &&
      row.derivedObjectKey &&
      object.key === row.objectKey &&
      row.objectKey !== row.derivedObjectKey
    ) {
      await deleteObject(object.key).catch(() => undefined);
      continue;
    }
    if (
      row.status === "READY" &&
      object.key === row.derivedObjectKey &&
      row.bytes !== null &&
      BigInt(object.bytes) !== row.bytes
    )
      sizeMismatch += 1;
  }
  const missing = rows.filter(
    (row) =>
      row.status === "READY" &&
      (!row.derivedObjectKey || !seen.has(row.derivedObjectKey)),
  );
  if (missing.length)
    await m04SystemWorkspaceTransaction(workspaceId, requestId, async (tx) => {
      await tx.mediaAsset.updateMany({
        where: {
          workspaceId,
          status: "READY",
          id: { in: missing.map((row) => row.id) },
        },
        data: {
          status: "FAILED",
          rejectionCode: "OBJECT_MISSING",
          nextAttemptAt: null,
        },
      });
      await writeAudit(tx, {
        action: "storage.object.missing",
        targetType: "Workspace",
        targetId: workspaceId,
        workspaceId,
        after: {
          count: missing.length,
          assetIds: missing.slice(0, 50).map((row) => row.id),
        },
        requestId,
      });
    });
  return { strayDeleted, strayKept, missing: missing.length, sizeMismatch };
}

/**
 * Việc hằng ngày của phần khác (kho: thùng rác quá hạn) chạy cho từng
 * workspace TRƯỚC khi xóa object đã đánh dấu, để đánh dấu mới được xóa ngay.
 */
type DailyTask = (workspaceId: string, requestId: string) => Promise<unknown>;
const dailyTasks = new Map<string, DailyTask>();

export function registerStorageDailyTask(key: string, task: DailyTask) {
  dailyTasks.set(key, task);
}

/** Việc hằng ngày cho mọi workspace (STORAGE-047/048). */
export async function runStorageDaily(requestId: string) {
  const workspaces = await systemTransaction(requestId, (tx) =>
    tx.workspaceUsage.findMany({ select: { workspaceId: true } }),
  );
  const summary = {
    workspaces: 0,
    orphaned: 0,
    reconciled: 0,
    missing: 0,
    strayDeleted: 0,
  };
  for (const { workspaceId } of workspaces) {
    const orphans = await sweepOrphans(workspaceId, requestId);
    for (const task of dailyTasks.values()) await task(workspaceId, requestId);
    await purgeMarkedObjects(workspaceId, requestId);
    const objects = await compareWorkspaceObjects(workspaceId, requestId);
    const usage = await reconcileWorkspaceBytes(workspaceId, requestId);
    summary.workspaces += 1;
    summary.orphaned += orphans.orphaned;
    summary.missing += objects.missing;
    summary.strayDeleted += objects.strayDeleted;
    if (usage.changed) summary.reconciled += 1;
  }
  return summary;
}
