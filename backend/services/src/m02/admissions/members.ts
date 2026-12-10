/**
 * Giáo viên thêm thẳng học viên đã có trong workspace vào lớp (quyết định chủ
 * dự án 09/12/2026): không cần học viên bấm nhận lời. Dùng lại kiểm tra của
 * lời mời (sức chứa, hàng chờ, học phí riêng) rồi ghi vào lớp ngay trong cùng
 * transaction, nên lịch sử vẫn có lời mời nguồn `EXISTING_STUDENT`/`REJOIN`.
 * Học viên nhận email "Đã vào lớp"; email lời mời không được gửi vì lời mời
 * đã ở trạng thái ACCEPTED khi worker xử lý.
 */
import { classMemberAddSchema, type BulkOutcome } from "@qllh/domain";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { withCapacityLock } from "../shared/coordinator";
import { ownedClass } from "./common";
import { enrollInLock } from "./acceptance";
import {
  bulkOutcome,
  expireStale,
  issueInLock,
  withSavepoint,
} from "./invitations";

/**
 * Học viên của workspace chưa ở trong lớp (đang học/tạm nghỉ) để chọn thêm.
 * Không có `classId` (trang tạo lớp mới, lớp chưa tồn tại) thì trả mọi học
 * viên đang hoạt động của workspace.
 */
export async function listAddableStudents(actor: M02Actor, classId?: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      if (classId) await ownedClass(tx, workspaceId, classId);
      const rows = await tx.workspaceStudent.findMany({
        where: {
          workspaceId,
          user: { role: "STUDENT", status: "ACTIVE" },
          ...(classId
            ? {
                memberships: {
                  none: { classId, status: { in: ["ACTIVE", "PAUSED"] } },
                },
              }
            : {}),
        },
        orderBy: { code: "asc" },
        take: 500,
        select: {
          id: true,
          code: true,
          user: { select: { name: true, email: true } },
        },
      });
      return rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.user?.name ?? "",
        email: row.user?.email ?? "",
      }));
    },
  );
}

/** Thêm ≤20 học viên có sẵn vào lớp; kết quả từng người (không hỏng cả lô). */
export async function addStudentsToClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const input = classMemberAddSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [classId] },
        async (lock) => {
          await expireStale(tx, lock, actor.requestId);
          const results: Array<{
            studentId: string;
            outcome: BulkOutcome;
            code?: string;
          }> = [];
          const ids = [...new Set(input.studentIds)];
          for (const [index, studentId] of ids.entries()) {
            try {
              const added = await withSavepoint(
                tx,
                `add_${index}`,
                async () => {
                  const student = await tx.workspaceStudent.findFirst({
                    where: {
                      id: studentId,
                      workspaceId,
                      user: { role: "STUDENT", status: "ACTIVE" },
                    },
                    select: {
                      code: true,
                      user: { select: { id: true, name: true, email: true } },
                    },
                  });
                  if (!student?.user) throw new NotFound();
                  const issued = await issueInLock(
                    tx,
                    lock,
                    {
                      classId,
                      email: student.user.email,
                      name: student.user.name,
                      feeOverride: input.feeOverride,
                      feeReason: input.feeReason,
                      feeChoice: input.feeChoice,
                      waitlistBypassReason: input.waitlistBypassReason,
                    },
                    { actorId: actor.id, requestId: actor.requestId },
                  );
                  await enrollInLock(tx, lock, {
                    invitationId: issued.invitationId,
                    userId: student.user.id,
                    actorId: actor.id,
                    requestId: actor.requestId,
                    addedBy: actor.id,
                  });
                  return student.code;
                },
              );
              results.push({ studentId, outcome: "ADDED", code: added });
            } catch (error) {
              if (ids.length === 1 && !(error instanceof NotFound)) throw error;
              results.push({
                studentId,
                outcome:
                  error instanceof NotFound ? "NOT_FOUND" : bulkOutcome(error),
              });
            }
          }
          return { results };
        },
      );
    },
  );
}

class NotFound extends Error {}
