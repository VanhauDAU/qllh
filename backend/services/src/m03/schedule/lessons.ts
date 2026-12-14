/**
 * Buổi học: tạo lẻ/bù/bổ sung, sửa theo phạm vi, công bố, hủy/khôi phục,
 * hoàn thành/mở lại, xóa nháp, ghi chú riêng (thiết kế M03 mục 7.2, 8.4, 8.5;
 * SCHEDULE-009–037). Mọi lệnh ghi khóa Workspace → lớp → buổi rồi đọc giờ DB.
 */
import { z } from "zod";
import {
  classAllows,
  dstKey,
  lessonBulkDeleteSchema,
  lessonBulkPublishSchema,
  lessonCancelSchema,
  lessonCompleteSchema,
  lessonCreateSchema,
  lessonNoteSchema,
  lessonReopenSchema,
  lessonScheduleVisibilitySchema,
  lessonUpdateSchema,
  lessonVersionSchema,
  resolveLessonTime,
  weekdayOf,
  type LessonChangeScope,
  type LessonLocalOrigin,
  type RecurrenceRule,
} from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import {
  withIdempotency,
  type IdempotencyGuard,
  type IdempotencyOptions,
} from "../../m01/shared";
import {
  decryptField,
  encryptField,
  m02Error,
  teacherTransaction,
  type M02Actor,
} from "../../m02/shared";
import {
  m03Error,
  M03_EVENTS,
  nextLessonCode,
  readM03Settings,
  previewRescheduleHooks,
  runLessonHooks,
} from "../shared";
import {
  addMonths,
  assertLessonVersion,
  assertNoOverlap,
  emitScheduleEvent,
  findLesson,
  lessonSetKey,
  listHolidaysBetween,
  liveLessonCount,
  lockClass,
  lockLessons,
  mapScheduleErrors,
  teacherLesson,
  writeRevision,
  type LessonRow,
  type Tx,
} from "./common";

const idSchema = z.string().min(1);
const HOUR = 3_600_000;

function minutesBetween(row: { startsAt: Date; endsAt: Date }) {
  return Math.round((row.endsAt.getTime() - row.startsAt.getTime()) / 60_000);
}

function hookContext(tx: Tx, actor: M02Actor, workspaceId: string, now: Date) {
  return {
    tx,
    workspaceId,
    now,
    actorId: actor.id,
    requestId: actor.requestId,
  };
}

async function classOf(tx: Tx, workspaceId: string, classId: string) {
  const row = await tx.classroom.findFirst({
    where: { workspaceId, id: classId },
    select: {
      id: true,
      status: true,
      timezone: true,
      mode: true,
      location: true,
      meetingUrlCipher: true,
      meetingUrlKeyVer: true,
      meetingProvider: true,
      meetSpaceName: true,
      meetOwnerEmail: true,
    },
  });
  if (!row) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

function assertClassWritable(status: string, publish: boolean) {
  if (status !== "DRAFT" && status !== "ACTIVE")
    throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_STATE" });
  if (publish && status !== "ACTIVE")
    throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_NOT_ACTIVE" });
}

/** Nguồn link (ADR 0008): sửa tay → MANUAL; Meet → kèm tên phòng/chủ phòng. */
export type LinkSource = {
  meetingProvider: "MANUAL" | "GOOGLE_MEET";
  meetSpaceName: string | null;
  meetOwnerEmail: string | null;
};
export const MANUAL_LINK: LinkSource = {
  meetingProvider: "MANUAL",
  meetSpaceName: null,
  meetOwnerEmail: null,
};

/** Link sau khi áp hình thức: buổi trực tiếp không giữ link (CHECK DB). */
function linkFields(
  mode: "ONLINE" | "IN_PERSON",
  cipher: Uint8Array | null,
  keyVersion: number | null,
  source: LinkSource = MANUAL_LINK,
) {
  return mode === "ONLINE" && cipher
    ? {
        meetingUrlCipher: cipher as Uint8Array<ArrayBuffer>,
        meetingUrlKeyVer: keyVersion,
        meetingProvider: source.meetingProvider,
        meetSpaceName: source.meetSpaceName,
        meetOwnerEmail: source.meetOwnerEmail,
      }
    : { meetingUrlCipher: null, meetingUrlKeyVer: null, ...MANUAL_LINK };
}

function sameBytes(a: Uint8Array | null, b: Uint8Array | null) {
  if (a === null || b === null) return a === b;
  return Buffer.from(a).equals(Buffer.from(b));
}

// ---------------------------------------------------------------------------
// Đọc
// ---------------------------------------------------------------------------

/** Tab Lịch học của lớp: danh sách buổi + thống kê số buổi (mục 8.11). */
export async function listClassLessons(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await tx.classroom.findFirst({
        where: { workspaceId, id: classId },
        select: {
          id: true,
          status: true,
          timezone: true,
          plannedSessions: true,
        },
      });
      if (!classroom) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
      const [rows, recurrences, [clock]] = await Promise.all([
        tx.lesson.findMany({
          where: { workspaceId, classId },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        }),
        tx.recurrence.findMany({
          where: { workspaceId, classId, status: "ACTIVE" },
          select: {
            id: true,
            rule: true,
            timezone: true,
            localStartDate: true,
          },
        }),
        tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`,
      ]);
      const lessons = rows.map(teacherLesson);
      // Ngày nghỉ trong khoảng ngày của các buổi: đánh dấu buổi trùng ngày
      // nghỉ (chỉ cảnh báo, không tự hủy — Q08).
      const dates = lessons.map((row) => row.localOrigin.localDate).sort();
      const holidays = dates.length
        ? await listHolidaysBetween(
            tx,
            workspaceId,
            dates[0]!,
            dates[dates.length - 1]!,
          )
        : [];
      const count = (predicate: (row: LessonRow) => boolean) =>
        rows.filter(predicate).length;
      const scheduled = count(
        (row) => row.status === "SCHEDULED" || row.status === "COMPLETED",
      );
      const completed = count((row) => row.status === "COMPLETED");
      return {
        classId,
        classStatus: classroom.status,
        timezone: classroom.timezone,
        now: clock!.now,
        lessons,
        holidays,
        recurrences: recurrences.map((item) => ({
          id: item.id,
          timezone: item.timezone,
          localStartDate: item.localStartDate.toISOString().slice(0, 10),
          rule: item.rule as RecurrenceRule,
        })),
        stats: {
          planned: classroom.plannedSessions,
          scheduled,
          completed,
          cancelled: count(
            (row) => row.status === "CANCELLED" && !row.hiddenFromSchedule,
          ),
          makeup: count(
            (row) => row.kind === "MAKEUP" && row.status !== "CANCELLED",
          ),
          drafts: count((row) => row.status === "DRAFT"),
          /** Đã qua giờ kết thúc mà chưa hoàn thành (việc cần làm — Q04). */
          overdue: count(
            (row) =>
              row.status === "SCHEDULED" &&
              row.endsAt.getTime() <= clock!.now.getTime(),
          ),
        },
      };
    },
  );
}

/** Chi tiết một buổi cho giáo viên: link, ghi chú riêng, lịch sử thay đổi. */
export async function getLesson(actor: M02Actor, lessonId: string) {
  idSchema.parse(lessonId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await findLesson(tx, workspaceId, lessonId);
      const [note, revisions, makeup, absences, classroom] = await Promise.all([
        tx.lessonPrivateNote.findFirst({ where: { workspaceId, lessonId } }),
        tx.lessonRevision.findMany({
          where: { workspaceId, lessonId },
          orderBy: { version: "desc" },
          take: 50,
          select: {
            version: true,
            kind: true,
            scope: true,
            before: true,
            after: true,
            reason: true,
            createdAt: true,
          },
        }),
        tx.lesson.findFirst({
          where: {
            workspaceId,
            makeupForId: lessonId,
            status: { not: "CANCELLED" },
          },
          select: { id: true, code: true, startsAt: true, status: true },
        }),
        tx.absenceRequest.count({
          where: {
            workspaceId,
            lessonId,
            status: { in: ["PENDING", "APPROVED"] },
          },
        }),
        tx.classroom.findFirst({
          where: { workspaceId, id: row.classId },
          select: { id: true, code: true, name: true, status: true },
        }),
      ]);
      return {
        lesson: teacherLesson(row),
        classroom,
        note: note ? { body: note.body, version: note.version } : null,
        revisions,
        makeup,
        currentAbsences: absences,
      };
    },
  );
}

// ---------------------------------------------------------------------------
// Tạo buổi lẻ / bù / bổ sung (SCHEDULE-009–012, 033, 035)
// ---------------------------------------------------------------------------

export async function createLesson(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  idSchema.parse(classId);
  const input = lessonCreateSchema.parse(rawInput);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m03.lesson.create",
      key: options?.idempotencyKey,
      payload: { classId, input },
    },
    (guard) => createLessonOnce(actor, classId, input, guard),
  );
}

function createLessonOnce(
  actor: M02Actor,
  classId: string,
  input: z.infer<typeof lessonCreateSchema>,
  guard: IdempotencyGuard,
) {
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      guard(tx, () =>
        lockClass(tx, workspaceId, [classId], async (lock) => {
          const classroom = await classOf(tx, workspaceId, classId);
          assertClassWritable(classroom.status, input.publish);
          if (input.makeupForId) {
            const original = await findLesson(
              tx,
              workspaceId,
              input.makeupForId,
            );
            if (original.classId !== classId || original.status !== "CANCELLED")
              throw m03Error("LESSON_STATE_INVALID", {
                reason: "MAKEUP_NOT_CANCELLED",
              });
          }
          const time = resolveLessonTime({
            localDate: input.localDate,
            startLocal: input.startLocal,
            durationMin: input.durationMin,
            timezone: classroom.timezone,
            dstChoice: input.dstChoice,
          });
          if (!time.ok)
            throw m03Error("DST_CHOICE_REQUIRED", {
              dates: [
                {
                  localDate: input.localDate,
                  startLocal: input.startLocal,
                  dst: time.dst,
                },
              ],
            });
          const past = time.startsAt.getTime() < lock.now.getTime();
          if (past && !input.pastReason) throw m03Error("PAST_REASON_REQUIRED");
          const settings = await readM03Settings(tx, [
            "schedule.max_lessons_per_class",
            "schedule.horizon_months",
          ]);
          if (
            (await liveLessonCount(tx, workspaceId, classId)) + 1 >
            settings["schedule.max_lessons_per_class"]
          )
            throw m03Error("LESSON_LIMIT_REACHED");
          if (
            time.startsAt.getTime() >
            addMonths(lock.now, settings["schedule.horizon_months"]).getTime()
          )
            throw m03Error("LESSON_HORIZON_EXCEEDED");
          if (input.publish) await assertNoOverlap(tx, workspaceId, [time], []);

          const overridden =
            input.mode !== undefined ||
            input.location !== undefined ||
            input.meetingUrl !== undefined;
          const mode = input.mode ?? classroom.mode;
          const encrypted =
            input.meetingUrl === undefined
              ? {
                  cipher: classroom.meetingUrlCipher,
                  keyVersion: classroom.meetingUrlKeyVer,
                  source: {
                    meetingProvider: classroom.meetingProvider,
                    meetSpaceName: classroom.meetSpaceName,
                    meetOwnerEmail: classroom.meetOwnerEmail,
                  } as LinkSource,
                }
              : input.meetingUrl
                ? { ...encryptField(input.meetingUrl), source: MANUAL_LINK }
                : { cipher: null, keyVersion: null, source: MANUAL_LINK };
          const code = await nextLessonCode(tx, classId);
          const created = await tx.lesson.create({
            data: {
              workspaceId,
              classId,
              makeupForId: input.makeupForId ?? null,
              code,
              title: input.title ?? null,
              startsAt: time.startsAt,
              endsAt: time.endsAt,
              timezone: classroom.timezone,
              localOrigin: {
                localDate: input.localDate,
                startLocal: input.startLocal,
                endLocal: time.endLocal,
                ...(time.dstChoice ? { dstChoice: time.dstChoice } : {}),
              },
              mode,
              modeOverridden: overridden,
              location:
                input.location !== undefined
                  ? input.location
                  : classroom.location,
              ...linkFields(
                mode,
                encrypted.cipher,
                encrypted.keyVersion,
                encrypted.source,
              ),
              kind: input.kind,
              status: input.publish ? "SCHEDULED" : "DRAFT",
              publishedAt: input.publish ? lock.now : null,
              pastCreationReason: past ? input.pastReason! : null,
              createdById: actor.id,
              version: input.publish ? 1 : 0,
            },
          });
          await writeRevision(tx, {
            workspaceId,
            lesson: { ...created, version: 0, status: "DRAFT" },
            kind: "CREATED",
            scope: "THIS",
            reason: created.pastCreationReason,
            actorId: actor.id,
          });
          if (input.publish)
            await writeRevision(tx, {
              workspaceId,
              lesson: created,
              kind: "PUBLISHED",
              scope: "THIS",
              actorId: actor.id,
            });
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonCreated,
            classId,
            lessonIds: [created.id],
            dedupe: created.id,
            extra: { kind: input.kind },
            outbox: false,
          });
          if (input.publish)
            await emitScheduleEvent(tx, {
              actor,
              workspaceId,
              event: M03_EVENTS.lessonsPublished,
              classId,
              lessonIds: [created.id],
              dedupe: `${created.id}:${created.version}`,
            });
          return teacherLesson(created);
        }),
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Sửa buổi theo phạm vi (SCHEDULE-027–031, 038, 045)
// ---------------------------------------------------------------------------

type PlannedChange = {
  before: LessonRow;
  data: Prisma.LessonUncheckedUpdateInput & {
    startsAt: Date;
    endsAt: Date;
    localOrigin: LessonLocalOrigin;
  };
  timeChanged: boolean;
  linkChanged: boolean;
  fieldChanged: boolean;
};

/** Áp các trường không phải thời gian (hình thức, địa điểm, link, tiêu đề, nội dung). */
function applyFields(
  row: LessonRow,
  input: z.infer<typeof lessonUpdateSchema>,
  encrypted: { cipher: Uint8Array; keyVersion: number } | null,
) {
  const mode = input.mode ?? row.mode;
  const nextCipher =
    input.meetingUrl === undefined
      ? row.meetingUrlCipher
      : (encrypted?.cipher ?? null);
  const nextKey =
    input.meetingUrl === undefined
      ? row.meetingUrlKeyVer
      : (encrypted?.keyVersion ?? null);
  // Link giữ nguyên (so bản rõ, IV mỗi lần mã hóa khác nhau) thì giữ nguồn.
  const sameLink =
    input.meetingUrl === undefined ||
    (!!input.meetingUrl &&
      !!row.meetingUrlCipher &&
      decryptField(row.meetingUrlCipher) === input.meetingUrl);
  const link = linkFields(
    mode,
    sameLink && input.meetingUrl !== undefined
      ? row.meetingUrlCipher
      : nextCipher,
    sameLink && input.meetingUrl !== undefined ? row.meetingUrlKeyVer : nextKey,
    sameLink
      ? {
          meetingProvider: row.meetingProvider,
          meetSpaceName: row.meetSpaceName,
          meetOwnerEmail: row.meetOwnerEmail,
        }
      : MANUAL_LINK,
  );
  const location = input.location !== undefined ? input.location : row.location;
  const title = input.title !== undefined ? input.title : row.title;
  const linkChanged =
    !sameBytes(link.meetingUrlCipher, row.meetingUrlCipher) ||
    mode !== row.mode;
  const fieldChanged =
    linkChanged || location !== row.location || title !== row.title;
  return {
    data: {
      mode,
      location,
      title,
      ...link,
      ...(input.mode !== undefined ||
      input.location !== undefined ||
      input.meetingUrl !== undefined
        ? { modeOverridden: true }
        : {}),
    },
    linkChanged,
    fieldChanged,
  };
}

function planTime(
  row: LessonRow,
  target: { localDate: string; startLocal: string; durationMin: number },
  dstChoices: Record<string, string>,
) {
  const choice = dstChoices[dstKey(target.localDate, target.startLocal)] as
    Parameters<typeof resolveLessonTime>[0]["dstChoice"] | undefined;
  const origin = row.localOrigin as LessonLocalOrigin;
  const unchanged =
    target.localDate === origin.localDate &&
    target.startLocal === origin.startLocal &&
    target.durationMin === minutesBetween(row);
  if (unchanged)
    return {
      ok: true as const,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      origin,
    };
  const time = resolveLessonTime({
    ...target,
    timezone: row.timezone,
    dstChoice: choice ?? null,
  });
  if (!time.ok) return { ok: false as const, dst: time.dst, ...target };
  return {
    ok: true as const,
    startsAt: time.startsAt,
    endsAt: time.endsAt,
    origin: {
      localDate: target.localDate,
      startLocal: target.startLocal,
      endLocal: time.endLocal,
      ...(time.dstChoice ? { dstChoice: time.dstChoice } : {}),
    } as LessonLocalOrigin,
  };
}

export async function updateLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  idSchema.parse(lessonId);
  const input = lessonUpdateSchema.parse(rawInput);
  const encrypted = input.meetingUrl ? encryptField(input.meetingUrl) : null;
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const probe = await findLesson(tx, workspaceId, lessonId);
      return lockClass(tx, workspaceId, [probe.classId], async (lock) => {
        const now = lock.now;
        const anchor = (await lockLessons(tx, workspaceId, [lessonId])).get(
          lessonId,
        )!;
        assertLessonVersion(anchor, input.expectedVersion);
        if (anchor.status === "CANCELLED")
          throw m03Error("LESSON_STATE_INVALID", { reason: "CANCELLED" });
        const anchorOrigin = anchor.localOrigin as LessonLocalOrigin;
        const scope: LessonChangeScope = input.scope;

        // --- chọn các buổi chịu ảnh hưởng
        let targets: LessonRow[] = [anchor];
        if (scope !== "THIS") {
          if (!anchor.recurrenceId)
            throw m03Error("LESSON_STATE_INVALID", { reason: "NOT_SERIES" });
          if (input.localDate && input.localDate !== anchorOrigin.localDate)
            throw m03Error("LESSON_STATE_INVALID", {
              reason: "SERIES_DATE_CHANGE",
            });
          const from =
            scope === "THIS_AND_FOLLOWING" &&
            anchor.startsAt.getTime() > now.getTime()
              ? anchor.startsAt
              : now;
          const series = await tx.lesson.findMany({
            where: {
              workspaceId,
              recurrenceId: anchor.recurrenceId,
              status: { in: ["DRAFT", "SCHEDULED"] },
              startsAt: { gte: from },
              ...(input.overrideExceptions
                ? {}
                : { OR: [{ isSeriesException: false }, { id: lessonId }] }),
            },
            orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          });
          const locked = await lockLessons(
            tx,
            workspaceId,
            series.map((row) => row.id),
          );
          targets = series
            .map((row) => locked.get(row.id)!)
            .filter((row) => row.startsAt.getTime() > now.getTime());
          if (!targets.some((row) => row.id === lessonId)) {
            // Buổi đang chọn đã bắt đầu: chỉ áp cho các buổi sau.
            if (targets.length === 0)
              throw m03Error("LESSON_STATE_INVALID", {
                reason: "NO_FUTURE_LESSONS",
              });
          }
        }

        // --- giờ mới: cả chuỗi chỉ đổi buổi cùng "khung" (thứ + giờ bắt đầu)
        const timeRequested =
          input.localDate !== undefined ||
          input.startLocal !== undefined ||
          input.durationMin !== undefined;
        const sameSlot = (row: LessonRow) => {
          const origin = row.localOrigin as LessonLocalOrigin;
          return (
            weekdayOf(origin.localDate) === weekdayOf(anchorOrigin.localDate) &&
            origin.startLocal === anchorOrigin.startLocal
          );
        };
        const plans: PlannedChange[] = [];
        const dstMissing: Array<{
          localDate: string;
          startLocal: string;
          dst: string;
        }> = [];
        for (const row of targets) {
          const origin = row.localOrigin as LessonLocalOrigin;
          const applyTime =
            timeRequested && (scope === "THIS" || sameSlot(row));
          const time = applyTime
            ? planTime(
                row,
                {
                  localDate:
                    scope === "THIS"
                      ? (input.localDate ?? origin.localDate)
                      : origin.localDate,
                  startLocal: input.startLocal ?? origin.startLocal,
                  durationMin: input.durationMin ?? minutesBetween(row),
                },
                input.dstChoices,
              )
            : {
                ok: true as const,
                startsAt: row.startsAt,
                endsAt: row.endsAt,
                origin,
              };
          if (!time.ok) {
            dstMissing.push({
              localDate: time.localDate,
              startLocal: time.startLocal,
              dst: time.dst,
            });
            continue;
          }
          const fields = applyFields(row, input, encrypted);
          const timeChanged =
            time.startsAt.getTime() !== row.startsAt.getTime() ||
            time.endsAt.getTime() !== row.endsAt.getTime();
          plans.push({
            before: row,
            data: {
              ...fields.data,
              startsAt: time.startsAt,
              endsAt: time.endsAt,
              localOrigin: time.origin,
            },
            timeChanged,
            linkChanged: fields.linkChanged,
            fieldChanged: fields.fieldChanged,
          });
        }
        if (dstMissing.length > 0)
          throw m03Error("DST_CHOICE_REQUIRED", { dates: dstMissing });

        // --- lý do: sửa sai buổi đã bắt đầu/đã hoàn thành; sát giờ; đặt vào quá khứ
        const settings = await readM03Settings(tx, [
          "schedule.short_notice_hours",
        ]);
        const shortNotice = settings["schedule.short_notice_hours"] * HOUR;
        const correction =
          scope === "THIS" &&
          anchor.status !== "DRAFT" &&
          (anchor.status === "COMPLETED" ||
            anchor.startsAt.getTime() <= now.getTime());
        const changed = plans.filter(
          (plan) => plan.timeChanged || plan.fieldChanged,
        );
        if (correction && changed.length > 0 && !input.reason)
          throw m03Error("CORRECTION_REASON_REQUIRED");
        const rescheduledLive = changed.filter(
          (plan) => plan.timeChanged && plan.before.status !== "DRAFT",
        );
        if (
          !correction &&
          !input.reason &&
          rescheduledLive.some(
            (plan) =>
              plan.before.startsAt.getTime() - now.getTime() < shortNotice ||
              plan.data.startsAt.getTime() - now.getTime() < shortNotice,
          )
        )
          throw m03Error("SHORT_NOTICE_REASON_REQUIRED");
        if (
          !correction &&
          !input.reason &&
          changed.some(
            (plan) =>
              plan.timeChanged && plan.data.startsAt.getTime() < now.getTime(),
          )
        )
          throw m03Error("PAST_REASON_REQUIRED");

        // --- trùng lịch (chỉ buổi đã công bố/hoàn thành)
        const liveRanges = changed
          .filter((plan) => plan.timeChanged && plan.before.status !== "DRAFT")
          .map((plan) => ({
            startsAt: plan.data.startsAt,
            endsAt: plan.data.endsAt,
          }));
        if (liveRanges.length > 0)
          await assertNoOverlap(
            tx,
            workspaceId,
            liveRanges,
            targets.map((row) => row.id),
          );

        const affectedAbsences = await tx.absenceRequest.count({
          where: {
            workspaceId,
            lessonId: { in: rescheduledLive.map((plan) => plan.before.id) },
            status: { in: ["PENDING", "APPROVED"] },
          },
        });
        if (input.dryRun)
          return {
            dryRun: true as const,
            scope,
            lessons: changed.map((plan) => ({
              id: plan.before.id,
              code: plan.before.code,
              status: plan.before.status,
              before: {
                startsAt: plan.before.startsAt,
                endsAt: plan.before.endsAt,
              },
              after: {
                startsAt: plan.data.startsAt,
                endsAt: plan.data.endsAt,
              },
              timeChanged: plan.timeChanged,
              linkChanged: plan.linkChanged,
            })),
            skippedExceptions:
              scope === "THIS" || input.overrideExceptions
                ? 0
                : await tx.lesson.count({
                    where: {
                      workspaceId,
                      recurrenceId: anchor.recurrenceId,
                      isSeriesException: true,
                      status: { in: ["DRAFT", "SCHEDULED"] },
                      startsAt: { gt: now },
                      id: { not: lessonId },
                    },
                  }),
            affectedAbsences,
            // Tác động của các milestone sau, ví dụ lịch công bố sẽ đến hạn ngay.
            impact: await previewRescheduleHooks({
              tx,
              workspaceId,
              now,
              changes: rescheduledLive.map((plan) => ({
                lessonId: plan.before.id,
                startsAt: plan.data.startsAt,
              })),
            }),
          };
        if (changed.length === 0)
          return {
            dryRun: false as const,
            lessons: targets.map(teacherLesson),
          };

        // --- tách chuỗi khi đổi giờ cả chuỗi (mục 8.4)
        let splitId: string | null = null;
        if (scope !== "THIS" && changed.some((plan) => plan.timeChanged)) {
          const old = await tx.recurrence.findFirst({
            where: { workspaceId, id: anchor.recurrenceId! },
          });
          if (old) {
            const rule = old.rule as RecurrenceRule;
            const slots = rule.slots.map((slot) =>
              slot.weekday === weekdayOf(anchorOrigin.localDate) &&
              slot.startLocal === anchorOrigin.startLocal
                ? {
                    ...slot,
                    startLocal: input.startLocal ?? slot.startLocal,
                    durationMin: input.durationMin ?? slot.durationMin,
                  }
                : slot,
            );
            const first = changed[0]!.data.localOrigin.localDate;
            const split = await tx.recurrence.create({
              data: {
                workspaceId,
                classId: old.classId,
                timezone: old.timezone,
                localStartDate: new Date(`${first}T00:00:00.000Z`),
                rule: {
                  ...rule,
                  slots,
                  dstChoices: { ...rule.dstChoices, ...input.dstChoices },
                } as unknown as Prisma.InputJsonObject,
                splitFromId: old.id,
                createdById: actor.id,
                // Buổi khung khác vẫn ở chuỗi gốc tới mốc này; chuỗi tách
                // nối tiếp từ đó để không sinh lại các ngày đã có.
                generatedThrough: old.generatedThrough,
              },
            });
            await tx.recurrence.update({
              where: { id: old.id },
              data: { status: "ENDED", version: { increment: 1 } },
            });
            splitId = split.id;
            await emitScheduleEvent(tx, {
              actor,
              workspaceId,
              event: M03_EVENTS.recurrenceSplit,
              classId: old.classId,
              lessonIds: changed.map((plan) => plan.before.id),
              targetType: "Recurrence",
              targetId: split.id,
              dedupe: split.id,
              extra: { recurrenceId: split.id, splitFromId: old.id },
              outbox: false,
            });
          }
        }

        // --- ghi
        const results: LessonRow[] = [];
        for (const plan of changed) {
          const before = plan.before;
          const inSeries = before.recurrenceId !== null;
          const updated = await tx.lesson.update({
            where: { id: before.id },
            data: {
              ...plan.data,
              localOrigin: plan.data.localOrigin as Prisma.InputJsonObject,
              ...(scope === "THIS" && inSeries
                ? { isSeriesException: true }
                : {}),
              ...(splitId && plan.timeChanged ? { recurrenceId: splitId } : {}),
              ...(before.status === "DRAFT" &&
              plan.data.startsAt.getTime() < now.getTime()
                ? { pastCreationReason: input.reason ?? null }
                : {}),
              version: { increment: 1 },
            },
          });
          results.push(updated);
          await writeRevision(tx, {
            workspaceId,
            lesson: updated,
            kind: correction
              ? "CORRECTED"
              : plan.timeChanged && before.status !== "DRAFT"
                ? "RESCHEDULED"
                : "EDITED",
            scope,
            before,
            reason: input.reason ?? null,
            actorId: actor.id,
            linkChanged: plan.linkChanged,
          });
        }
        const live = results.filter((row) => row.status !== "DRAFT");
        const timeIds = changed
          .filter((plan) => plan.timeChanged && plan.before.status !== "DRAFT")
          .map((plan) => plan.before.id);
        const fieldIds = changed
          .filter(
            (plan) =>
              plan.before.status !== "DRAFT" &&
              !plan.timeChanged &&
              plan.fieldChanged,
          )
          .map((plan) => plan.before.id);
        const classId = anchor.classId;
        const stamp = `${lessonId}:${anchor.version + 1}:${scope}`;
        if (correction && live.length > 0)
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonCorrected,
            classId,
            lessonIds: live.map((row) => row.id),
            dedupe: stamp,
            reason: input.reason,
            extra: { timeChanged: timeIds.length > 0 },
          });
        else {
          if (timeIds.length > 0)
            await emitScheduleEvent(tx, {
              actor,
              workspaceId,
              event: M03_EVENTS.lessonRescheduled,
              classId,
              lessonIds: timeIds,
              dedupe: `${stamp}:time`,
              reason: input.reason,
              extra: { scope },
            });
          if (fieldIds.length > 0)
            await emitScheduleEvent(tx, {
              actor,
              workspaceId,
              event: M03_EVENTS.lessonUpdated,
              classId,
              lessonIds: fieldIds,
              dedupe: `${stamp}:fields`,
              extra: {
                scope,
                linkChanged: changed.some((plan) => plan.linkChanged),
              },
            });
        }
        const draftIds = results
          .filter((row) => row.status === "DRAFT")
          .map((row) => row.id);
        if (draftIds.length > 0)
          await emitScheduleEvent(tx, {
            actor,
            workspaceId,
            event: M03_EVENTS.lessonUpdated,
            classId,
            lessonIds: draftIds,
            dedupe: `${stamp}:drafts`,
            outbox: false,
          });
        if (timeIds.length > 0)
          await runLessonHooks(hookContext(tx, actor, workspaceId, now), {
            kind: "rescheduled",
            lessonIds: timeIds,
          });
        return { dryRun: false as const, lessons: results.map(teacherLesson) };
      });
    }),
  );
}

// ---------------------------------------------------------------------------
// Công bố (SCHEDULE-020–026, 047)
// ---------------------------------------------------------------------------

async function publishIn(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
  items: ReadonlyArray<{ id: string; expectedVersion: number }>,
) {
  const probes = await tx.lesson.findMany({
    where: { workspaceId, id: { in: items.map((item) => item.id) } },
    select: { id: true, classId: true },
  });
  if (probes.length !== new Set(items.map((item) => item.id)).size)
    throw m03Error("LESSON_NOT_FOUND");
  const classIds = [...new Set(probes.map((probe) => probe.classId))];
  return lockClass(tx, workspaceId, classIds, async (lock) => {
    for (const klass of lock.classes.values())
      if (klass.status !== "ACTIVE")
        throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_NOT_ACTIVE" });
    const rows = await lockLessons(
      tx,
      workspaceId,
      items.map((item) => item.id),
    );
    for (const item of items) {
      const row = rows.get(item.id)!;
      assertLessonVersion(row, item.expectedVersion);
      if (row.status !== "DRAFT")
        throw m03Error("LESSON_STATE_INVALID", {
          reason: "NOT_DRAFT",
          code: row.code,
        });
    }
    const list = items.map((item) => rows.get(item.id)!);
    await assertNoOverlap(
      tx,
      workspaceId,
      list,
      list.map((row) => row.id),
    );
    const published: LessonRow[] = [];
    for (const row of list) {
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "SCHEDULED",
          publishedAt: lock.now,
          version: { increment: 1 },
        },
      });
      published.push(updated);
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "PUBLISHED",
        scope: items.length > 1 ? "BULK" : "THIS",
        actorId: actor.id,
      });
    }
    // Gộp theo lớp + lô: một thông báo/học viên (SCHEDULE-047).
    for (const classId of classIds) {
      const ids = published
        .filter((row) => row.classId === classId)
        .map((row) => row.id);
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonsPublished,
        classId,
        lessonIds: ids,
        dedupe: `${classId}:${lessonSetKey(ids)}:${lock.now.getTime()}`,
      });
    }
    await runLessonHooks(hookContext(tx, actor, workspaceId, lock.now), {
      kind: "published",
      lessonIds: published.map((row) => row.id),
    });
    return published.map(teacherLesson);
  });
}

export async function publishLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  idSchema.parse(lessonId);
  const input = lessonVersionSchema.parse(rawInput);
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const [lesson] = await publishIn(tx, actor, workspaceId, [
        { id: lessonId, expectedVersion: input.expectedVersion },
      ]);
      return lesson!;
    }),
  );
}

export async function publishLessons(actor: M02Actor, rawInput: unknown) {
  const input = lessonBulkPublishSchema.parse(rawInput);
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      publishIn(tx, actor, workspaceId, input.lessons),
    ),
  );
}

// ---------------------------------------------------------------------------
// Chuyển trạng thái một buổi
// ---------------------------------------------------------------------------

async function withLockedLesson<T>(
  actor: M02Actor,
  lessonId: string,
  expectedVersion: number,
  work: (input: {
    tx: Tx;
    workspaceId: string;
    row: LessonRow;
    now: Date;
    classStatus: string;
  }) => Promise<T>,
) {
  idSchema.parse(lessonId);
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const probe = await findLesson(tx, workspaceId, lessonId);
      return lockClass(tx, workspaceId, [probe.classId], async (lock) => {
        const row = (await lockLessons(tx, workspaceId, [lessonId])).get(
          lessonId,
        )!;
        assertLessonVersion(row, expectedVersion);
        return work({
          tx,
          workspaceId,
          row,
          now: lock.now,
          classStatus: lock.classes.get(row.classId)!.status,
        });
      });
    }),
  );
}

function pendingAssignmentCount(tx: Tx, workspaceId: string, lessonId: string) {
  return tx.assignmentRelease.count({
    where: { workspaceId, lessonId, status: "PENDING" },
  });
}

export function previewLessonCancellation(actor: M02Actor, lessonId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await findLesson(tx, workspaceId, lessonId);
      if (lesson.status !== "SCHEDULED")
        throw m03Error("LESSON_STATE_INVALID", { reason: lesson.status });
      return {
        version: lesson.version,
        pendingAssignments: await pendingAssignmentCount(
          tx,
          workspaceId,
          lesson.id,
        ),
      };
    },
  );
}

/** Hủy buổi đã công bố: lý do bắt buộc (SCHEDULE-032). */
export async function cancelLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonCancelSchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row, now }) => {
      if (row.status !== "SCHEDULED")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      if (
        input.expectedPendingAssignments !== undefined &&
        input.expectedPendingAssignments !==
          (await pendingAssignmentCount(tx, workspaceId, row.id))
      )
        throw m03Error("LESSON_STATE_INVALID", { reason: "STALE_VERSION" });
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelReason: input.reason,
          version: { increment: 1 },
        },
      });
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "CANCELLED",
        scope: "THIS",
        before: row,
        reason: input.reason,
        actorId: actor.id,
      });
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonCancelled,
        classId: row.classId,
        lessonIds: [row.id],
        dedupe: `${row.id}:${updated.version}`,
        reason: input.reason,
      });
      await runLessonHooks(hookContext(tx, actor, workspaceId, now), {
        kind: "cancelled",
        lessonIds: [row.id],
      });
      return teacherLesson(updated);
    },
  );
}

/** Ẩn hoặc hiện buổi đã hủy trên lịch, giữ trạng thái và hồ sơ buổi. */
export async function setLessonScheduleVisibility(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonScheduleVisibilitySchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row, classStatus }) => {
      if (row.status !== "CANCELLED")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      if (!classAllows("scheduleVisibility", classStatus))
        throw m03Error("LESSON_STATE_INVALID", { reason: classStatus });
      if (row.hiddenFromSchedule === input.hidden) return teacherLesson(row);

      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: { hiddenFromSchedule: input.hidden, version: { increment: 1 } },
      });
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "EDITED",
        scope: "THIS",
        before: row,
        actorId: actor.id,
      });
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonUpdated,
        classId: row.classId,
        lessonIds: [row.id],
        dedupe: `${row.id}:${updated.version}`,
        extra: { hiddenFromSchedule: input.hidden },
        outbox: false,
      });
      return teacherLesson(updated);
    },
  );
}

/** Khôi phục buổi đã hủy (SCHEDULE-034): không có buổi bù hiệu lực, không trùng. */
export async function restoreLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonVersionSchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row, now, classStatus }) => {
      if (row.status !== "CANCELLED")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      if (classStatus !== "ACTIVE")
        throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_NOT_ACTIVE" });
      const makeup = await tx.lesson.findFirst({
        where: {
          workspaceId,
          makeupForId: row.id,
          status: { not: "CANCELLED" },
        },
        select: { code: true },
      });
      if (makeup) throw m03Error("MAKEUP_EXISTS", { code: makeup.code });
      await assertNoOverlap(tx, workspaceId, [row], [row.id]);
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "SCHEDULED",
          cancelledAt: null,
          cancelReason: null,
          hiddenFromSchedule: false,
          version: { increment: 1 },
        },
      });
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "RESTORED",
        scope: "THIS",
        before: row,
        actorId: actor.id,
      });
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonRestored,
        classId: row.classId,
        lessonIds: [row.id],
        dedupe: `${row.id}:${updated.version}`,
      });
      await runLessonHooks(hookContext(tx, actor, workspaceId, now), {
        kind: "restored",
        lessonIds: [row.id],
      });
      return teacherLesson(updated);
    },
  );
}

/** Đánh dấu hoàn thành; trước giờ kết thúc cần lý do (SCHEDULE-036/037). */
export async function completeLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonCompleteSchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row, now }) => {
      if (row.status !== "SCHEDULED")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      const early = now.getTime() < row.endsAt.getTime();
      if (early && !input.reason)
        throw m03Error("LESSON_STATE_INVALID", {
          reason: "EARLY_NEEDS_REASON",
        });
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "COMPLETED",
          completedAt: now,
          completionNote: input.note ?? null,
          version: { increment: 1 },
        },
      });
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "COMPLETED",
        scope: "THIS",
        reason: early ? input.reason : null,
        actorId: actor.id,
      });
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonCompleted,
        classId: row.classId,
        lessonIds: [row.id],
        dedupe: `${row.id}:${updated.version}`,
        reason: early ? input.reason : null,
        extra: { early },
        outbox: false,
      });
      await runLessonHooks(hookContext(tx, actor, workspaceId, now), {
        kind: "completed",
        lessonIds: [row.id],
      });
      return teacherLesson(updated);
    },
  );
}

/** Mở lại buổi đã hoàn thành để sửa sai (lý do + audit; join vẫn bị chặn theo giờ). */
export async function reopenLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonReopenSchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row, now }) => {
      if (row.status !== "COMPLETED")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      const updated = await tx.lesson.update({
        where: { id: row.id },
        data: {
          status: "SCHEDULED",
          completedAt: null,
          completionNote: null,
          version: { increment: 1 },
        },
      });
      await writeRevision(tx, {
        workspaceId,
        lesson: updated,
        kind: "REOPENED",
        scope: "THIS",
        before: row,
        reason: input.reason,
        actorId: actor.id,
      });
      await emitScheduleEvent(tx, {
        actor,
        workspaceId,
        event: M03_EVENTS.lessonReopened,
        classId: row.classId,
        lessonIds: [row.id],
        dedupe: `${row.id}:${updated.version}`,
        reason: input.reason,
        outbox: false,
      });
      await runLessonHooks(hookContext(tx, actor, workspaceId, now), {
        kind: "reopened",
        lessonIds: [row.id],
      });
      return teacherLesson(updated);
    },
  );
}

/**
 * Đếm phụ thuộc chặn xóa nháp: buổi bù trỏ tới, nhận xét (ADR 0013) và tài liệu gắn
 * buổi chưa gỡ (thiết kế M04 mục 8.12, F-06). Trả các buổi có phụ thuộc.
 */
export async function draftDependents(
  tx: Tx,
  workspaceId: string,
  ids: readonly string[],
) {
  const [makeups, feedback, lessonDocuments, assignments, pinned] =
    await Promise.all([
      tx.lesson.groupBy({
        by: ["makeupForId"],
        where: { workspaceId, makeupForId: { in: [...ids] } },
        _count: { _all: true },
      }),
      tx.lessonFeedback.groupBy({
        by: ["lessonId"],
        where: { workspaceId, lessonId: { in: [...ids] } },
        _count: { _all: true },
      }),
      tx.lessonDocument.groupBy({
        by: ["lessonId"],
        where: { workspaceId, lessonId: { in: [...ids] }, removedAt: null },
        _count: { _all: true },
      }),
      // M05 (F-04): bài tập gắn buổi; giáo viên gỡ khỏi buổi trước khi xóa.
      tx.assignment.groupBy({
        by: ["lessonId"],
        where: { workspaceId, lessonId: { in: [...ids] } },
        _count: { _all: true },
      }),
      tx.assignmentRelease.findMany({
        where: { workspaceId, lessonId: { in: [...ids] }, status: "PENDING" },
        select: { lessonId: true, assignment: { select: { lessonId: true } } },
      }),
    ]);
  const result = new Map<
    string,
    {
      makeups: number;
      feedback: number;
      lessonDocuments: number;
      assignments: number;
    }
  >();
  const entry = (id: string) => {
    let value = result.get(id);
    if (!value) {
      value = { makeups: 0, feedback: 0, lessonDocuments: 0, assignments: 0 };
      result.set(id, value);
    }
    return value;
  };
  for (const row of makeups)
    if (row.makeupForId) entry(row.makeupForId).makeups = row._count._all;
  for (const row of feedback) entry(row.lessonId).feedback = row._count._all;
  for (const row of lessonDocuments)
    entry(row.lessonId).lessonDocuments = row._count._all;
  for (const row of assignments)
    if (row.lessonId) entry(row.lessonId).assignments = row._count._all;
  for (const row of pinned)
    if (row.lessonId && row.lessonId !== row.assignment.lessonId)
      entry(row.lessonId).assignments += 1;
  return result;
}

/** Xóa các buổi nháp đã khóa, đã kiểm tra trạng thái và không phụ thuộc. */
async function removeDrafts(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
  rows: readonly LessonRow[],
) {
  if (rows.length === 0) return;
  for (const row of rows)
    await emitScheduleEvent(tx, {
      actor,
      workspaceId,
      event: M03_EVENTS.lessonDeleted,
      classId: row.classId,
      lessonIds: [row.id],
      dedupe: row.id,
      extra: { code: row.code },
      outbox: false,
    });
  const ids = rows.map((row) => row.id);
  // Liên kết tài liệu đã gỡ (removedAt) chỉ còn là lịch sử của buổi nháp
  // sắp xóa; FK Restrict nên dọn trước.
  await tx.lessonDocument.deleteMany({
    where: { workspaceId, lessonId: { in: ids }, removedAt: { not: null } },
  });
  // LessonRevision xóa theo FK ON DELETE CASCADE (runtime không có quyền DELETE).
  await tx.lesson.deleteMany({ where: { workspaceId, id: { in: ids } } });
}

/** Xóa buổi nháp không phụ thuộc (mã không tái dùng — M03-D13). */
export async function deleteDraftLesson(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = lessonVersionSchema.parse(rawInput);
  return withLockedLesson(
    actor,
    lessonId,
    input.expectedVersion,
    async ({ tx, workspaceId, row }) => {
      if (row.status !== "DRAFT")
        throw m03Error("LESSON_STATE_INVALID", { reason: row.status });
      const blocked = (await draftDependents(tx, workspaceId, [row.id])).get(
        row.id,
      );
      if (blocked) throw m03Error("LESSON_HAS_DEPENDENTS", blocked);
      await removeDrafts(tx, actor, workspaceId, [row]);
      return { id: row.id, deleted: true };
    },
  );
}

/**
 * Xóa nhiều buổi nháp một lần (chọn nhiều ở tab Lịch học). Một buổi lệch
 * version hoặc không còn là nháp thì cả lô dừng, không xóa gì; buổi có phụ
 * thuộc (buổi bù, nhận xét, tài liệu, bài tập) được giữ lại và trả về trong `kept` để
 * giáo viên biết, các buổi còn lại vẫn xóa.
 */
export async function deleteDraftLessons(actor: M02Actor, rawInput: unknown) {
  const input = lessonBulkDeleteSchema.parse(rawInput);
  const ids = [...new Set(input.lessons.map((item) => item.id))];
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const probes = await tx.lesson.findMany({
        where: { workspaceId, id: { in: ids } },
        select: { id: true, classId: true },
      });
      if (probes.length !== ids.length) throw m03Error("LESSON_NOT_FOUND");
      const classIds = [...new Set(probes.map((probe) => probe.classId))];
      return lockClass(tx, workspaceId, classIds, async () => {
        const rows = await lockLessons(tx, workspaceId, ids);
        for (const item of input.lessons) {
          const row = rows.get(item.id)!;
          assertLessonVersion(row, item.expectedVersion);
          if (row.status !== "DRAFT")
            throw m03Error("LESSON_STATE_INVALID", {
              reason: "NOT_DRAFT",
              code: row.code,
            });
        }
        const blocked = await draftDependents(tx, workspaceId, ids);
        const list = ids.map((id) => rows.get(id)!);
        await removeDrafts(
          tx,
          actor,
          workspaceId,
          list.filter((row) => !blocked.has(row.id)),
        );
        return {
          deleted: list
            .filter((row) => !blocked.has(row.id))
            .map((row) => row.id),
          kept: list
            .filter((row) => blocked.has(row.id))
            .map((row) => ({ id: row.id, code: row.code })),
        };
      });
    }),
  );
}

/** Ghi chú riêng của giáo viên cho buổi — không vào DTO học viên. */
export async function saveLessonNote(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  idSchema.parse(lessonId);
  const input = lessonNoteSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await findLesson(tx, workspaceId, lessonId);
      const current = await tx.lessonPrivateNote.findFirst({
        where: { workspaceId, lessonId },
      });
      if ((current?.version ?? null) !== input.expectedVersion)
        throw m03Error("LESSON_STATE_INVALID", {
          reason: "STALE_VERSION",
          expected: input.expectedVersion,
          actual: current?.version ?? null,
        });
      const body = input.body.trim();
      if (!body) {
        if (current) await tx.lessonPrivateNote.delete({ where: { lessonId } });
        return { body: "", version: null };
      }
      const saved = current
        ? await tx.lessonPrivateNote.update({
            where: { lessonId },
            data: { body, updatedById: actor.id, version: { increment: 1 } },
          })
        : await tx.lessonPrivateNote.create({
            data: { workspaceId, lessonId, body, updatedById: actor.id },
          });
      return { body: saved.body, version: saved.version };
    },
  );
}
