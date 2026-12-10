/**
 * `POST /api/m02/classes/{id}/meet-link` (thiết kế Google Meet mục 6.3): tạo
 * phòng Meet làm link mặc định của lớp (Q02: một phòng cho cả lớp). Không tự
 * áp dụng cho các buổi; trả số buổi tương lai chưa ghi đè để UI hỏi.
 */
import { z } from "zod";
import { DomainError, meetLinkCommandSchema } from "@qllh/domain";
import { Prisma } from "@qllh/database";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import { runMeetLinkCommand } from "../../integrations/google/meet-link";
import {
  dbNow,
  encryptField,
  M02_EVENTS,
  m02Error,
  type M02Actor,
} from "../shared";
import { teacherClass } from "./classes";

const idSchema = z.string().min(1);

type Tx = Prisma.TransactionClient;

async function classForMeet(tx: Tx, workspaceId: string, classId: string) {
  const row = await tx.classroom.findFirst({
    where: { workspaceId, id: classId },
  });
  if (!row) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

function assertMeetable(
  row: Awaited<ReturnType<typeof classForMeet>>,
  input: z.infer<typeof meetLinkCommandSchema>,
) {
  if (row.status !== "DRAFT" && row.status !== "ACTIVE")
    throw m02Error("CLASS_STATE_INVALID");
  if (row.mode !== "ONLINE")
    throw new DomainError("LESSON_NOT_ONLINE", undefined, 409);
  assertExpectedVersion(row.version, input.version);
  if (row.meetingUrlCipher && !input.replace)
    throw new DomainError("MEETING_LINK_EXISTS", undefined, 409);
}

/** Buổi tương lai chưa ghi đè hình thức/link sẽ nhận link nếu giáo viên đồng ý. */
export async function countInheritingLessons(
  tx: Tx,
  workspaceId: string,
  classId: string,
  now: Date,
) {
  return tx.lesson.count({
    where: {
      workspaceId,
      classId,
      status: { in: ["DRAFT", "SCHEDULED"] },
      startsAt: { gt: now },
      modeOverridden: false,
      mode: "ONLINE",
    },
  });
}

export async function createClassMeetLink(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
  options: { idempotencyKey?: string } = {},
) {
  idSchema.parse(classId);
  const input = meetLinkCommandSchema.parse(rawInput);
  return runMeetLinkCommand({
    actor,
    operation: "m02.class.meet_link.create",
    idempotencyKey: options.idempotencyKey,
    target: { type: "Classroom", id: classId },
    payload: { classId, ...input },
    precheck: async ({ tx, workspaceId }) =>
      assertMeetable(await classForMeet(tx, workspaceId, classId), input),
    write: async ({ tx, workspaceId }, space) => {
      await tx.$queryRaw`SELECT id FROM "Classroom"
        WHERE "workspaceId" = ${workspaceId} AND id = ${classId} FOR UPDATE`;
      const current = await classForMeet(tx, workspaceId, classId);
      assertMeetable(current, input);
      const encrypted = encryptField(space.meetingUri);
      const row = await tx.classroom.update({
        where: { id: classId },
        data: {
          meetingUrlCipher: encrypted.cipher as Uint8Array<ArrayBuffer>,
          meetingUrlKeyVer: encrypted.keyVersion,
          meetingProvider: "GOOGLE_MEET",
          meetSpaceName: space.spaceName,
          meetOwnerEmail: space.ownerEmail,
          version: { increment: 1 },
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M02_EVENTS.classUpdated,
        targetType: "Classroom",
        targetId: row.id,
        workspaceId,
        after: {
          code: row.code,
          status: row.status,
          version: row.version,
          linkChanged: true,
          provider: "GOOGLE_MEET",
        },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M02_EVENTS.classUpdated,
        dedupeKey: `${M02_EVENTS.classUpdated}:${row.id}:${row.version}`,
        payload: { workspaceId, classId: row.id, version: row.version },
      });
      const futureLessons = await countInheritingLessons(
        tx,
        workspaceId,
        classId,
        await dbNow(tx),
      );
      return {
        class: { ...teacherClass(row), baseFee: row.baseFee.toString() },
        replaced: current.meetingUrlCipher !== null,
        futureLessons,
      };
    },
  });
}
