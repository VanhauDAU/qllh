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
export type SyncKind =
  | "program_changed"
  | "schedule_changed"
  // M05: chỉ phát qua `signalAssignment` (đúng người được giao bài).
  | "assignments_changed"
  | "grading_changed";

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
 * Dữ liệu chung của lớp vừa đổi: báo giáo viên (các tab/thiết bị khác) và học
 * viên còn xem được lớp.
 * - `program_changed`: giáo án, tổng quan lớp.
 * - `schedule_changed`: mọi thay đổi buổi học, kể cả loại không sinh thông báo
 *   (đổi tên buổi, mở lại, xóa nháp). Thông báo lịch học do worker gửi sau và
 *   chỉ tới học viên, nên không đủ để các màn đang mở luôn đúng.
 */
export async function signalClassChanged(
  tx: Prisma.TransactionClient,
  kind: SyncKind,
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
  await signalSync(tx, kind, classId, [
    actorId,
    ...members.flatMap((row) =>
      row.student.userId ? [row.student.userId] : [],
    ),
  ]);
}
