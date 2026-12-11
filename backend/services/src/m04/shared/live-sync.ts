import type { Prisma } from "@qllh/database";

/**
 * Tín hiệu ĐỒNG BỘ dữ liệu qua kênh realtime (ADR 0012): báo "dữ liệu X vừa
 * đổi" cho các màn hình đang mở, KHÔNG tạo dòng Notification (không vào
 * chuông, không âm báo). Payload chỉ có định danh, client luôn tải lại qua API
 * đã kiểm quyền (NOTIFY-005/011). `pg_notify` chỉ giao khi transaction commit,
 * nên lệnh lỗi/rollback không phát gì.
 *
 * Loại tín hiệu phải khớp `SYNC_KINDS` ở `frontend/src/features/realtime/catalog.ts`.
 */
export const SYNC_CATEGORY = "SYNC";
export type SyncKind = "program_changed";

export async function signalSync(
  tx: Prisma.TransactionClient,
  kind: SyncKind,
  targetId: string,
  userIds: Iterable<string>,
) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return;
  await tx.$executeRaw`SELECT pg_notify(
    'qllh_realtime',
    json_build_object('u', u, 'id', ${targetId}::text, 'k', ${kind}::text, 'c', ${SYNC_CATEGORY}::text)::text
  ) FROM unnest(${ids}::text[]) AS u`;
}

/**
 * Chương trình lớp (giáo án, tổng quan lớp) vừa đổi: báo giáo viên (các tab/
 * thiết bị khác) và học viên còn xem được lớp (tab Chương trình của học viên).
 */
export async function signalProgramChanged(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
  actorId: string,
) {
  const members = await tx.membership.findMany({
    where: {
      workspaceId,
      classId,
      status: { in: ["ACTIVE", "PAUSED", "COMPLETED"] },
    },
    select: { student: { select: { userId: true } } },
  });
  await signalSync(tx, "program_changed", classId, [
    actorId,
    ...members.flatMap((row) =>
      row.student.userId ? [row.student.userId] : [],
    ),
  ]);
}
