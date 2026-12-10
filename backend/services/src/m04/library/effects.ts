/**
 * Hiệu ứng của kho với phần khác:
 * - `m04.materials.documents` (M04-D12): kết thúc lớp ở chế độ
 *   MATERIALS_AND_RESULTS giữ lại các chia sẻ đang hiệu lực làm tư liệu.
 * - Việc hằng ngày của lưu trữ: xóa vĩnh viễn tài liệu trong thùng rác quá hạn.
 */
import { shareState } from "@qllh/domain";
import { registerCompletionEffect } from "../../m02/shared/completion";
import {
  m04SystemWorkspaceTransaction,
  recordCompletionMaterial,
} from "../shared";
import { registerStorageDailyTask } from "../storage/lifecycle";
import { purgeExpiredTrashIn } from "./documents";

registerCompletionEffect({
  key: "m04.materials.documents",
  async onComplete({ tx, workspaceId, classId, mode, now }) {
    if (mode !== "MATERIALS_AND_RESULTS") return;
    const shares = await tx.documentShare.findMany({
      where: {
        workspaceId,
        classId,
        revokedAt: null,
        docVersion: {
          trashedAt: null,
          document: { trashedAt: null, purgedAt: null },
        },
      },
      select: {
        id: true,
        versionId: true,
        startsAt: true,
        expiresAt: true,
        revokedAt: true,
      },
    });
    await recordCompletionMaterial(tx, {
      workspaceId,
      classId,
      completedAt: now,
      items: shares
        .filter((share) => shareState(share, now) === "ACTIVE")
        .map((share) => ({
          kind: "DOCUMENT",
          shareId: share.id,
          versionId: share.versionId,
        })),
    });
  },
});

registerStorageDailyTask("m04.library.trash", (workspaceId, requestId) =>
  m04SystemWorkspaceTransaction(workspaceId, requestId, (tx) =>
    purgeExpiredTrashIn(tx, workspaceId, requestId),
  ),
);
