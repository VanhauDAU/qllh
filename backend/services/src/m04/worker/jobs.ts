/**
 * Phần mỗi phút của `m04-sweep` (thiết kế 14): đăng nhật ký hẹn giờ và báo
 * học viên khi chia sẻ hẹn bắt đầu tới giờ. Dự trữ hết hạn/thử lại/xóa đã
 * đánh dấu chạy ở `m04-storage-sweep` (5 phút) để lỗi kho không chặn đăng bài.
 */
import { systemTransaction } from "@qllh/database";
import { createId } from "../../m01/shared";
import { M04_EVENTS } from "../shared/events";
import {
  dbNow,
  m04SystemWorkspaceTransaction,
  workspaceIsActive,
} from "../shared/context";
import { publishDueJournals } from "../journal/index";
import { SCHEDULED_SHARE_GRACE_MS } from "./dispatch";

export const M04_WORKER_QUEUES = {
  /** Đăng nhật ký hẹn giờ + báo chia sẻ vừa bắt đầu (mỗi phút). */
  journalPublish: "m04-journal-publish",
} as const;

/** Số nhật ký tới hạn tối đa mỗi lượt (lượt sau đăng tiếp phần còn lại). */
export const JOURNAL_PUBLISH_BATCH = 50;
/** Chia sẻ hẹn bắt đầu trong khoảng này được quét bù khi worker dừng lâu. */
const SHARE_START_LOOKBACK_MS = 24 * 60 * 60_000;
const SHARE_START_BATCH = 200;

/**
 * Chia sẻ hẹn bắt đầu vừa tới giờ → một sự kiện `m04.document.shared` gộp
 * theo lớp + phút bắt đầu. Mọi chia sẻ của cùng phút đã có trước khi tới giờ
 * (hẹn phải sau lúc tạo), nên khóa dedupe theo lớp + phút đủ để quét lặp hay
 * hai worker không tạo trùng. Workspace bị khóa thì để lượt sau.
 */
export async function emitShareStarts(requestId: string) {
  const due = await systemTransaction(requestId, async (tx) => {
    const now = await dbNow(tx);
    const rows = await tx.documentShare.findMany({
      where: {
        revokedAt: null,
        startsAt: {
          lte: now,
          gt: new Date(now.getTime() - SHARE_START_LOOKBACK_MS),
        },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: {
        id: true,
        workspaceId: true,
        classId: true,
        startsAt: true,
        createdAt: true,
      },
      // Mới nhất trước: chia sẻ đã báo ở lượt trước không chiếm chỗ của chia sẻ mới.
      orderBy: [{ startsAt: "desc" }, { id: "asc" }],
      take: SHARE_START_BATCH,
    });
    return rows.filter(
      (row) =>
        row.startsAt.getTime() - row.createdAt.getTime() >
        SCHEDULED_SHARE_GRACE_MS,
    );
  });
  const groups = new Map<
    string,
    { workspaceId: string; classId: string; minute: string; ids: string[] }
  >();
  for (const row of due) {
    const minute = row.startsAt.toISOString().slice(0, 16);
    const key = `${row.workspaceId}:${row.classId}:${minute}`;
    const group = groups.get(key) ?? {
      workspaceId: row.workspaceId,
      classId: row.classId,
      minute,
      ids: [],
    };
    group.ids.push(row.id);
    groups.set(key, group);
  }
  let emitted = 0;
  for (const group of groups.values())
    emitted += await m04SystemWorkspaceTransaction(
      group.workspaceId,
      requestId,
      async (tx) => {
        if (!(await workspaceIsActive(tx, group.workspaceId))) return 0;
        const actionId = `start:${group.minute}`;
        const payload = {
          workspaceId: group.workspaceId,
          classId: group.classId,
          shareIds: group.ids,
          actionId,
        };
        return tx.$executeRaw`
          INSERT INTO "OutboxEvent" (id, type, "dedupeKey", payload)
          VALUES (${createId()}, ${M04_EVENTS.documentShared},
            ${`${M04_EVENTS.documentShared}:${group.classId}:${actionId}`},
            ${JSON.stringify(payload)}::jsonb)
          ON CONFLICT ("dedupeKey") DO NOTHING`;
      },
    );
  return { shares: due.length, emitted };
}

/** Một lượt mỗi phút: đăng nhật ký tới hạn rồi báo chia sẻ vừa bắt đầu. */
export async function runM04JournalPublish(requestId: string) {
  const now = await systemTransaction(requestId, (tx) => dbNow(tx));
  const journals = await publishDueJournals({
    now,
    limit: JOURNAL_PUBLISH_BATCH,
  });
  const shares = await emitShareStarts(requestId);
  return { journals, shares };
}
