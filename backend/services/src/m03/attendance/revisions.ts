import { z } from "zod";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import { m03Error } from "../shared/errors";

/**
 * Lịch sử ghi/sửa một ô điểm danh (M03 mục 7.3: "sửa = revision, hủy vẫn giữ
 * lịch sử"). Bảng `AttendanceRevision` chỉ thêm, không sửa/xóa; trước đây chưa
 * màn hình nào đọc. Giáo viên xem trong hộp sửa ô để biết ai sửa, lúc nào, từ
 * trạng thái nào sang trạng thái nào và vì sao.
 */
const markSchema = z
  .object({
    status: z.string().nullable().optional(),
    lateMinutes: z.number().nullable().optional(),
  })
  .nullable()
  .catch(null);

export type AttendanceRevisionItem = {
  version: number;
  kind: "CREATED" | "CORRECTED" | "VOIDED" | "HISTORY_ADJUSTED";
  before: { status: string | null; lateMinutes: number | null } | null;
  after: { status: string | null; lateMinutes: number | null } | null;
  reason: string | null;
  byMe: boolean;
  createdAt: string;
};

/** Tối đa số lần sửa trả về (mới nhất trước) — đủ cho hộp sửa ô. */
const REVISIONS_MAX = 50;

const mark = (value: unknown) => {
  const parsed = markSchema.parse(value);
  return parsed
    ? {
        status: parsed.status ?? null,
        lateMinutes: parsed.lateMinutes ?? null,
      }
    : null;
};

export async function listAttendanceRevisions(
  actor: M02Actor,
  attendanceId: string,
): Promise<AttendanceRevisionItem[]> {
  const id = z.string().min(1).max(40).parse(attendanceId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.attendance.findFirst({
        where: { id, workspaceId },
        select: { id: true },
      });
      if (!row) throw m03Error("ATTENDANCE_NOT_OPEN", undefined, 404);
      const revisions = await tx.attendanceRevision.findMany({
        where: { workspaceId, attendanceId: id },
        orderBy: [{ version: "desc" }, { createdAt: "desc" }],
        take: REVISIONS_MAX,
        select: {
          version: true,
          kind: true,
          before: true,
          after: true,
          reason: true,
          actorId: true,
          createdAt: true,
        },
      });
      return revisions.map((revision) => ({
        version: revision.version,
        kind: revision.kind,
        before: mark(revision.before),
        after: mark(revision.after),
        reason: revision.reason,
        byMe: revision.actorId === actor.id,
        createdAt: revision.createdAt.toISOString(),
      }));
    },
  );
}
