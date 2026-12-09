/**
 * Coordinator sức chứa (thiết kế M02 mục 8.1, ADR 0004 quyết định 2–3).
 * Thứ tự khóa bắt buộc cho MỌI luồng chiếm/nhả chỗ hoặc đổi sức chứa:
 *   1. Workspace FOR UPDATE  2. Classroom theo id tăng dần FOR UPDATE
 *   3. đọc đồng hồ DB sau khi có khóa  4. kiểm tra lại rồi mới ghi.
 * Không tự viết SELECT ... FOR UPDATE ở module khác; gọi withCapacityLock.
 */
import { Prisma } from "@qllh/database";
import { DomainError, type ClassStatus } from "@qllh/domain";

export type LockedWorkspace = {
  id: string;
  status: string;
  activeStudentLimit: number;
  studentsPerClass: number;
};

export type LockedClassroom = {
  id: string;
  status: ClassStatus;
  capacity: number;
  courseId: string;
  version: number;
};

export type CapacityLock = {
  now: Date;
  workspace: LockedWorkspace;
  classes: Map<string, LockedClassroom>;
};

export async function dbNow(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<
    Array<{ now: Date }>
  >`SELECT clock_timestamp() AS now`;
  return row!.now;
}

export async function withCapacityLock<T>(
  tx: Prisma.TransactionClient,
  input: { workspaceId: string; classIds: readonly string[] },
  work: (lock: CapacityLock) => Promise<T>,
) {
  const [workspace] = await tx.$queryRaw<LockedWorkspace[]>`
    SELECT w.id, w.status::text AS status,
      COALESCE(l."activeStudentLimit", 500) AS "activeStudentLimit",
      COALESCE(l."studentsPerClass", 100) AS "studentsPerClass"
    FROM "Workspace" w
    LEFT JOIN "WorkspaceLimit" l ON l."workspaceId" = w.id
    WHERE w.id = ${input.workspaceId}
    FOR UPDATE OF w`;
  if (!workspace) throw new DomainError("WORKSPACE_NOT_FOUND", undefined, 404);

  const ids = [...new Set(input.classIds)].sort();
  const classes = new Map<string, LockedClassroom>();
  if (ids.length > 0) {
    const rows = await tx.$queryRaw<LockedClassroom[]>`
      SELECT id, status::text AS status, capacity, "courseId", version
      FROM "Classroom"
      WHERE "workspaceId" = ${input.workspaceId} AND id IN (${Prisma.join(ids)})
      ORDER BY id
      FOR UPDATE`;
    for (const row of rows) classes.set(row.id, row);
    if (classes.size !== ids.length)
      throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  }

  const now = await dbNow(tx);
  return work({ now, workspace, classes });
}

/** Khóa phân biệt người (C21): tài khoản nếu đã biết, ngược lại email chuẩn hóa. */
export function personKey(input: { userId?: string | null; email: string }) {
  return input.userId
    ? `u:${input.userId}`
    : `e:${input.email.trim().toLowerCase()}`;
}
