/**
 * Link Google Meet cho buổi học (thiết kế Google Meet mục 6.2, 6.3; ADR 0008).
 *
 * - `createLessonMeetLink`: tạo phòng riêng cho một buổi, đặt
 *   `modeOverridden = true` như sửa link tay; buổi đã công bố thì báo học viên
 *   "link đã cập nhật" (không chứa link, SCHEDULE-045).
 * - `applyClassLinkToLessons`: áp link mặc định của lớp cho các buổi tương lai
 *   chưa ghi đè (thiết kế M03 mục 7.2), dùng sau khi tạo link Meet cho lớp.
 */
import { z } from "zod";
import { DomainError, meetLinkCommandSchema } from "@qllh/domain";
import { runMeetLinkCommand } from "../../integrations/google/meet-link";
import {
  dbNow,
  encryptField,
  teacherTransaction,
  type M02Actor,
} from "../../m02/shared";
import { assertExpectedVersion } from "../../m01/shared";
import { m03Error, M03_EVENTS } from "../shared";
import {
  assertLessonVersion,
  emitScheduleEvent,
  findLesson,
  lessonSetKey,
  lockClass,
  lockLessons,
  mapScheduleErrors,
  teacherLesson,
  writeRevision,
  type LessonRow,
} from "./common";

const idSchema = z.string().min(1);

function assertMeetable(
  row: LessonRow,
  now: Date,
  input: z.infer<typeof meetLinkCommandSchema>,
) {
  if (row.status !== "DRAFT" && row.status !== "SCHEDULED")
    throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
  if (row.endsAt.getTime() <= now.getTime())
    throw m03Error("LESSON_STATE_INVALID", { reason: "ENDED" });
  if (row.mode !== "ONLINE")
    throw new DomainError("LESSON_NOT_ONLINE", undefined, 409);
  assertLessonVersion(row, input.version);
  if (row.meetingUrlCipher && !input.replace)
    throw new DomainError("MEETING_LINK_EXISTS", undefined, 409, {
      published: row.status === "SCHEDULED",
    });
}

export async function createLessonMeetLink(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
  options: { idempotencyKey?: string } = {},
) {
  idSchema.parse(lessonId);
  const input = meetLinkCommandSchema.parse(rawInput);
  return runMeetLinkCommand({
    actor,
    operation: "m03.lesson.meet_link.create",
    idempotencyKey: options.idempotencyKey,
    target: { type: "Lesson", id: lessonId },
    payload: { lessonId, ...input },
    precheck: async ({ tx, workspaceId }) => {
      const row = await findLesson(tx, workspaceId, lessonId);
      assertMeetable(row, await dbNow(tx), input);
    },
    write: ({ tx, workspaceId }, space) =>
      mapScheduleErrors(async () => {
        const probe = await findLesson(tx, workspaceId, lessonId);
        return lockClass(tx, workspaceId, [probe.classId], async (lock) => {
          const row = (await lockLessons(tx, workspaceId, [lessonId])).get(
            lessonId,
          )!;
          assertMeetable(row, lock.now, input);
          const encrypted = encryptField(space.meetingUri);
          const updated = await tx.lesson.update({
            where: { id: lessonId },
            data: {
              meetingUrlCipher: encrypted.cipher as Uint8Array<ArrayBuffer>,
              meetingUrlKeyVer: encrypted.keyVersion,
              meetingProvider: "GOOGLE_MEET",
              meetSpaceName: space.spaceName,
              meetOwnerEmail: space.ownerEmail,
              modeOverridden: true,
              ...(row.recurrenceId ? { isSeriesException: true } : {}),
              version: { increment: 1 },
            },
          });
          await writeRevision(tx, {
            workspaceId,
            lesson: updated,
            kind: "EDITED",
            scope: "THIS",
            before: row,
            actorId: actor.id,
            linkChanged: true,
          });
          const published = updated.status === "SCHEDULED";
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonUpdated,
            classId: updated.classId,
            lessonIds: [updated.id],
            dedupe: `${updated.id}:${updated.version}:meet`,
            extra: {
              scope: "THIS",
              linkChanged: true,
              provider: "GOOGLE_MEET",
            },
            outbox: published,
          });
          return {
            lesson: teacherLesson(updated),
            replaced: row.meetingUrlCipher !== null,
            notified: published,
          };
        });
      }),
  });
}

const applySchema = z.object({
  classVersion: z.number().int().min(0),
  dryRun: z.boolean().default(false),
});

/**
 * Áp link mặc định của lớp cho buổi DRAFT/SCHEDULED chưa bắt đầu, chưa ghi đè
 * (`modeOverridden = false`) và đang trực tuyến. Buổi ghi đè giữ nguyên.
 */
export async function applyClassLinkToLessons(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = applySchema.parse(rawInput);
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      lockClass(tx, workspaceId, [classId], async (lock) => {
        const classroom = await tx.classroom.findFirst({
          where: { workspaceId, id: classId },
        });
        if (!classroom)
          throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
        assertExpectedVersion(classroom.version, input.classVersion);
        if (classroom.mode !== "ONLINE")
          throw new DomainError("LESSON_NOT_ONLINE", undefined, 409);
        const candidates = await tx.lesson.findMany({
          where: {
            workspaceId,
            classId,
            status: { in: ["DRAFT", "SCHEDULED"] },
            startsAt: { gt: lock.now },
            modeOverridden: false,
            mode: "ONLINE",
          },
          select: { id: true },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        });
        if (input.dryRun || candidates.length === 0)
          return { dryRun: input.dryRun, count: candidates.length };
        const locked = await lockLessons(
          tx,
          workspaceId,
          candidates.map((row) => row.id),
        );
        const live: string[] = [];
        const drafts: string[] = [];
        for (const before of locked.values()) {
          const updated = await tx.lesson.update({
            where: { id: before.id },
            data: {
              meetingUrlCipher:
                classroom.meetingUrlCipher as Uint8Array<ArrayBuffer> | null,
              meetingUrlKeyVer: classroom.meetingUrlKeyVer,
              meetingProvider: classroom.meetingUrlCipher
                ? classroom.meetingProvider
                : "MANUAL",
              meetSpaceName: classroom.meetingUrlCipher
                ? classroom.meetSpaceName
                : null,
              meetOwnerEmail: classroom.meetingUrlCipher
                ? classroom.meetOwnerEmail
                : null,
              version: { increment: 1 },
            },
          });
          await writeRevision(tx, {
            workspaceId,
            lesson: updated,
            kind: "EDITED",
            scope: "BULK",
            before,
            actorId: actor.id,
            linkChanged: true,
          });
          (updated.status === "SCHEDULED" ? live : drafts).push(updated.id);
        }
        const stamp = `${classId}:${classroom.version}:${lessonSetKey([...live, ...drafts])}`;
        if (live.length)
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonUpdated,
            classId,
            lessonIds: live,
            dedupe: `${stamp}:class-link`,
            extra: { scope: "BULK", linkChanged: true },
          });
        if (drafts.length)
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonUpdated,
            classId,
            lessonIds: drafts,
            dedupe: `${stamp}:class-link-drafts`,
            extra: { scope: "BULK", linkChanged: true },
            outbox: false,
          });
        return { dryRun: false, count: live.length + drafts.length };
      }),
    ),
  );
}
