/**
 * Quyền và chia sẻ dùng chung (hợp đồng mục 4 của m04-phan-cong.md). Kho tài
 * liệu (library) và nhật ký (journal) đều tạo chia sẻ qua đây — không ghi thẳng
 * `DocumentShare` ở chỗ khác. Gọi TRONG transaction giáo viên/worker đã gắn
 * workspace; kiểm tra lớp/workspace ACTIVE là việc của lệnh gọi.
 */
import type { Prisma } from "@qllh/database";
import { createId, writeAudit, writeOutbox } from "../../m01/shared";
import { M04_EVENTS } from "./events";
import { m04Error } from "./errors";

type Scope = { tx: Prisma.TransactionClient; workspaceId: string };

/** Phiên bản chưa có chia sẻ chưa thu hồi cho lớp (giữ thứ tự đầu vào, bỏ trùng). */
export async function listUnsharedVersions(
  { tx, workspaceId }: Scope,
  classId: string,
  versionIds: readonly string[],
) {
  const unique = [...new Set(versionIds)];
  if (!unique.length) return [];
  const shared = await tx.documentShare.findMany({
    where: {
      workspaceId,
      classId,
      versionId: { in: unique },
      revokedAt: null,
    },
    select: { versionId: true },
  });
  const sharedIds = new Set(shared.map((row) => row.versionId));
  return unique.filter((id) => !sharedIds.has(id));
}

/**
 * Mọi phiên bản phải dùng được: liên kết ngoài, hoặc tệp đã xác minh (`READY`),
 * chưa vào thùng rác. Không thì `OBJECT_NOT_READY` kèm danh sách.
 */
export async function assertVersionsReady(
  { tx, workspaceId }: Scope,
  versionIds: readonly string[],
) {
  const unique = [...new Set(versionIds)];
  if (!unique.length) return;
  const rows = await tx.documentVersion.findMany({
    where: { workspaceId, id: { in: unique } },
    select: {
      id: true,
      trashedAt: true,
      externalUrl: true,
      asset: { select: { status: true } },
      document: { select: { trashedAt: true } },
    },
  });
  const ready = new Set(
    rows
      .filter(
        (row) =>
          !row.trashedAt &&
          !row.document.trashedAt &&
          (row.externalUrl !== null || row.asset?.status === "READY"),
      )
      .map((row) => row.id),
  );
  const notReady = unique.filter((id) => !ready.has(id));
  if (notReady.length)
    throw m04Error("OBJECT_NOT_READY", { versionIds: notReady });
}

/**
 * Bảo đảm mỗi phiên bản có một chia sẻ chưa thu hồi cho lớp; tạo phần còn
 * thiếu (bắt đầu ngay, cho tải xuống, không hạn). Chạy đua an toàn nhờ partial
 * unique `document_share_live` + `ON CONFLICT DO NOTHING`. Ghi audit và một
 * outbox `m04.document.shared` gộp cho lần thao tác (khi có chia sẻ mới).
 */
export async function ensureClassShares(
  { tx, workspaceId }: Scope,
  input: {
    classId: string;
    versionIds: readonly string[];
    actorId: string;
    requestId: string;
    /** Gộp thông báo theo lớp + lần thao tác (vd. ID nhật ký + số lần đăng). */
    actionId?: string;
  },
) {
  const unique = [...new Set(input.versionIds)];
  const result = new Map<string, string>();
  if (!unique.length) return result;
  await assertVersionsReady({ tx, workspaceId }, unique);
  const created: string[] = [];
  for (const versionId of unique) {
    const id = createId();
    const inserted = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "DocumentShare" ("id", "workspaceId", "versionId", "classId", "allowDownload", "startsAt", "createdById", "updatedAt")
      VALUES (${id}, ${workspaceId}, ${versionId}, ${input.classId}, true, now(), ${input.actorId}, now())
      ON CONFLICT ("workspaceId", "versionId", "classId") WHERE "revokedAt" IS NULL DO NOTHING
      RETURNING id`;
    if (inserted[0]) created.push(inserted[0].id);
  }
  const rows = await tx.documentShare.findMany({
    where: {
      workspaceId,
      classId: input.classId,
      versionId: { in: unique },
      revokedAt: null,
    },
    select: { id: true, versionId: true },
  });
  for (const row of rows) result.set(row.versionId, row.id);
  if (created.length) {
    await writeAudit(tx, {
      actorId: input.actorId,
      action: "m04.share.created",
      targetType: "Classroom",
      targetId: input.classId,
      workspaceId,
      after: { shareIds: created },
      requestId: input.requestId,
    });
    const actionId = input.actionId ?? input.requestId;
    await writeOutbox(tx, {
      type: M04_EVENTS.documentShared,
      dedupeKey: `${M04_EVENTS.documentShared}:${input.classId}:${actionId}`,
      payload: {
        workspaceId,
        classId: input.classId,
        shareIds: created,
        actionId,
      },
    });
  }
  return result;
}

/** Chia sẻ đọc được tại thời điểm `at` (dùng cho kiểm tra phía giáo viên/worker). */
export async function isShareReadable(
  { tx, workspaceId }: Scope,
  shareId: string,
  at: Date,
) {
  const share = await tx.documentShare.findFirst({
    where: { workspaceId, id: shareId },
    select: {
      startsAt: true,
      expiresAt: true,
      revokedAt: true,
      docVersion: {
        select: {
          trashedAt: true,
          externalUrl: true,
          asset: { select: { status: true } },
        },
      },
    },
  });
  if (!share || share.revokedAt) return false;
  if (share.startsAt > at || (share.expiresAt && share.expiresAt <= at))
    return false;
  const version = share.docVersion;
  if (version.trashedAt) return false;
  return version.externalUrl !== null || version.asset?.status === "READY";
}
