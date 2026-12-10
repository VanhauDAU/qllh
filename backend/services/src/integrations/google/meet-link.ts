/**
 * Điều phối lệnh "Tạo link Google Meet" cho lớp/buổi (SQ-GM-02, GM-D06):
 *
 * 1. Khóa advisory CẤP PHIÊN theo `(workspaceId, đối tượng)` — không mở
 *    transaction — để request trùng (bấm hai lần) chờ rồi đọc kết quả đã lưu.
 * 2. Transaction ngắn: kiểm tra quyền, trạng thái, `version`, cờ/kết nối, hạn mức.
 * 3. Gọi Google NGOÀI mọi transaction.
 * 4. Transaction ghi: khóa hàng, so `version` lần nữa; lệch thì phòng vừa tạo
 *    bị bỏ (vô hại), ghi log/audit `meet_space_orphaned`.
 *
 * Idempotency dùng `IdempotencyRecord` của M01 (cùng hash payload, TTL 24 giờ).
 */
import { AdvisoryLockTimeout, withSessionAdvisoryLock } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import {
  idempotencyKeySchema,
  idempotencyRequestHash,
  withIdempotency,
  writeAudit,
} from "../../m01/shared";
import {
  resolveTeacherWorkspaceId,
  teacherTransaction,
  type M02Actor,
  type TeacherScope,
} from "../../m02/shared";
import {
  assertMeetRateLimit,
  assertMeetReady,
  createMeetSpace,
  INTEGRATION_EVENTS,
  meetLog,
  type CreatedMeetSpace,
} from "./service";

export type MeetLinkTarget = { type: "Classroom" | "Lesson"; id: string };

/** Mã lỗi coi là "dữ liệu đã đổi trong lúc gọi Google". */
function isStale(error: unknown) {
  return (
    error instanceof DomainError &&
    (error.code === "STALE_VERSION" ||
      (error.code === "LESSON_STATE_INVALID" &&
        error.details?.reason === "STALE_VERSION"))
  );
}

async function storedResult<T>(
  actor: M02Actor,
  operation: string,
  key: string,
  payload: unknown,
): Promise<{ found: true; value: T } | { found: false }> {
  const hash = idempotencyRequestHash(payload);
  return teacherTransaction(actor, { write: false }, async ({ tx }) => {
    const row = await tx.idempotencyRecord.findUnique({
      where: { actorId_operation_key: { actorId: actor.id, operation, key } },
    });
    if (!row || row.expiresAt.getTime() <= Date.now() || row.result === null)
      return { found: false } as const;
    if (row.requestHash !== hash)
      throw new DomainError("IDEMPOTENCY_CONFLICT", undefined, 409);
    return { found: true, value: row.result as T } as const;
  });
}

export async function runMeetLinkCommand<T>(input: {
  actor: M02Actor;
  operation: string;
  idempotencyKey?: string;
  target: MeetLinkTarget;
  /** Payload đã parse (kèm tham số đường dẫn) để băm idempotency. */
  payload: unknown;
  /** Kiểm tra trước khi gọi Google (quyền, trạng thái, version, link có sẵn). */
  precheck: (scope: TeacherScope) => Promise<void>;
  /** Ghi link trong transaction; tự khóa hàng và so version lần nữa. */
  write: (scope: TeacherScope, space: CreatedMeetSpace) => Promise<T>;
}): Promise<T> {
  const { actor, operation, target } = input;
  const key =
    input.idempotencyKey === undefined
      ? undefined
      : idempotencyKeySchema.parse(input.idempotencyKey);
  const workspaceId = await resolveTeacherWorkspaceId(actor);
  try {
    return await withSessionAdvisoryLock(
      `meet:${workspaceId}:${target.type}:${target.id}`,
      async () => {
        if (key) {
          const done = await storedResult<T>(
            actor,
            operation,
            key,
            input.payload,
          );
          if (done.found) return done.value;
        }
        await teacherTransaction(actor, { write: true }, async (scope) => {
          await input.precheck(scope);
          await assertMeetReady(scope.tx, scope.workspaceId);
          await assertMeetRateLimit(scope.tx, scope.workspaceId);
        });
        const space = await createMeetSpace(actor, workspaceId);
        try {
          return await withIdempotency(
            { actorId: actor.id, operation, key, payload: input.payload },
            (guard) =>
              teacherTransaction(actor, { write: true }, (scope) =>
                guard(scope.tx, async () => {
                  const result = await input.write(scope, space);
                  await writeAudit(scope.tx, {
                    actorId: actor.id,
                    action: INTEGRATION_EVENTS.meetLinkCreated,
                    targetType: target.type,
                    targetId: target.id,
                    workspaceId: scope.workspaceId,
                    after: { provider: "GOOGLE_MEET" },
                    requestId: actor.requestId,
                  });
                  return result;
                }),
              ),
          );
        } catch (error) {
          if (isStale(error)) {
            meetLog("meet_space_orphaned", {
              workspaceId,
              targetType: target.type,
            });
            await teacherTransaction(actor, { write: false }, ({ tx }) =>
              writeAudit(tx, {
                actorId: actor.id,
                action: INTEGRATION_EVENTS.meetSpaceOrphaned,
                targetType: target.type,
                targetId: target.id,
                workspaceId,
                requestId: actor.requestId,
              }),
            ).catch(() => undefined);
          }
          throw error;
        }
      },
    );
  } catch (error) {
    if (error instanceof AdvisoryLockTimeout)
      throw new DomainError("IDEMPOTENCY_CONFLICT", undefined, 409, {
        reason: "IN_PROGRESS",
      });
    throw error;
  }
}
