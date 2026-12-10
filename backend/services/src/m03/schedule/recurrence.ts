/**
 * Lịch lặp: xem trước (không ghi) và tạo (thiết kế M03 mục 8.3; SCHEDULE-001–023).
 * Mở rộng theo giờ địa phương ở @qllh/domain `expandRecurrence`.
 */
import { z } from "zod";
import {
  expandRecurrence,
  instantToLocal,
  isOpenRule,
  M03_LIMITS,
  ruleFromPlannedSchedule,
  scheduleCreateSchema,
  schedulePreviewSchema,
  type ExpandedRow,
  type RecurrenceRule,
} from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import {
  withIdempotency,
  type IdempotencyGuard,
  type IdempotencyOptions,
} from "../../m01/shared";
import {
  dbNow,
  m02Error,
  teacherTransaction,
  type M02Actor,
} from "../../m02/shared";
import {
  m03Error,
  M03_EVENTS,
  nextLessonCodes,
  readM03Settings,
} from "../shared";
import {
  addMonths,
  emitScheduleEvent,
  findOverlaps,
  liveLessonCount,
  loadHolidays,
  lockClass,
  mapScheduleErrors,
  overlapsWithin,
  previewHash,
  studentConflicts,
  type Tx,
} from "./common";

const idSchema = z.string().min(1);

export type PreviewFlag =
  | "HOLIDAY_SKIPPED"
  | "DST_CHOICE_REQUIRED"
  | "DST_SKIPPED"
  | "CONFLICT"
  | "DRAFT_CONFLICT"
  | "GAP_WARNING"
  | "STUDENT_CONFLICT"
  | "PAST";

export type PreviewRow = {
  localDate: string;
  startLocal: string;
  endLocal: string | null;
  durationMin: number;
  startsAt: string | null;
  endsAt: string | null;
  /** Giờ theo múi giờ người xem khi khác múi giờ lớp (SCHEDULE-018). */
  viewer: { date: string; time: string } | null;
  dst: "GAP" | "OVERLAP" | null;
  dstChoice: string | null;
  flags: PreviewFlag[];
  conflicts: Array<{
    code: string;
    classCode: string;
    className: string;
    startsAt: string;
    endsAt: string;
    draft: boolean;
  }>;
  studentConflicts: number;
};

type ClassForSchedule = {
  id: string;
  status: string;
  timezone: string;
};

type PreviewResult = {
  timezone: string;
  rows: PreviewRow[];
  /** Số buổi sẽ tạo (dòng có giờ hợp lệ). */
  lessonCount: number;
  blocking: {
    dstRequired: number;
    past: number;
    conflicts: number;
    batchExceeded: boolean;
    classExceeded: boolean;
    horizonExceeded: boolean;
  };
  limits: {
    perBatch: number;
    perClass: number;
    existing: number;
    horizonMonths: number;
  };
  hash: string;
  /** Dữ liệu dùng nội bộ khi tạo. */
  expanded: ExpandedRow[];
};

/** Ngày cuối cùng của khoảng sinh trước cho lịch liên tục (giờ địa phương). */
export function rollingLastDate(
  localStartDate: string,
  now: Date,
  timezone: string,
) {
  const today = instantToLocal(now, timezone).date;
  const from = localStartDate > today ? localStartDate : today;
  const date = new Date(`${from}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + M03_LIMITS.rollingWeeks * 7);
  return date.toISOString().slice(0, 10);
}

async function computePreview(
  tx: Tx,
  input: {
    workspaceId: string;
    classroom: ClassForSchedule;
    localStartDate: string;
    rule: RecurrenceRule;
    timezone: string;
    viewerTimezone?: string;
    now: Date;
  },
): Promise<PreviewResult> {
  const settings = await readM03Settings(tx, [
    "schedule.max_lessons_per_batch",
    "schedule.max_lessons_per_class",
    "schedule.horizon_months",
    "schedule.min_gap_warning_minutes",
  ]);
  const perBatch = settings["schedule.max_lessons_per_batch"];
  const horizonMonths = settings["schedule.horizon_months"];
  const horizon = addMonths(input.now, horizonMonths);
  const open = isOpenRule(input.rule);
  // Xét thêm một tháng sau giới hạn để phát hiện lịch vượt thay vì cắt im lặng.
  // Lịch liên tục chỉ sinh trước `rollingWeeks` tuần kể từ hôm nay hoặc ngày
  // bắt đầu (ngày nào muộn hơn); phần sau do job hằng ngày sinh thêm.
  const lastDate = open
    ? rollingLastDate(input.localStartDate, input.now, input.timezone)
    : instantToLocal(addMonths(horizon, 1), input.timezone).date;
  const firstDate =
    input.localStartDate < lastDate ? input.localStartDate : lastDate;
  const holidays = await loadHolidays(
    tx,
    input.workspaceId,
    firstDate,
    lastDate,
  );
  const { rows: expanded, truncated } = expandRecurrence({
    rule: input.rule,
    timezone: input.timezone,
    localStartDate: input.localStartDate,
    holidays,
    maxRows: perBatch,
    lastDate,
  });

  const timed = expanded
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.startsAt && row.endsAt);
  const ranges = timed.map(({ row }) => ({
    startsAt: row.startsAt!,
    endsAt: row.endsAt!,
  }));
  const [hits, gaps, students, existing] = await Promise.all([
    findOverlaps(tx, {
      workspaceId: input.workspaceId,
      ranges,
      statuses: ["SCHEDULED", "COMPLETED", "DRAFT"],
    }),
    settings["schedule.min_gap_warning_minutes"] > 0
      ? findOverlaps(tx, {
          workspaceId: input.workspaceId,
          ranges,
          statuses: ["SCHEDULED", "COMPLETED"],
          padMinutes: settings["schedule.min_gap_warning_minutes"],
        })
      : Promise.resolve([]),
    studentConflicts(tx, input.classroom.id, ranges),
    liveLessonCount(tx, input.workspaceId, input.classroom.id),
  ]);
  const within = overlapsWithin(ranges);

  const rows: PreviewRow[] = expanded.map((row) => ({
    localDate: row.localDate,
    startLocal: row.startLocal,
    endLocal: row.endLocal ?? null,
    durationMin: row.durationMin,
    startsAt: row.startsAt?.toISOString() ?? null,
    endsAt: row.endsAt?.toISOString() ?? null,
    viewer:
      row.startsAt &&
      input.viewerTimezone &&
      input.viewerTimezone !== input.timezone
        ? (({ date, time }) => ({ date, time }))(
            instantToLocal(row.startsAt, input.viewerTimezone),
          )
        : null,
    dst: row.dst ?? null,
    dstChoice: row.dstChoice ?? null,
    flags:
      row.status === "HOLIDAY_SKIPPED"
        ? ["HOLIDAY_SKIPPED"]
        : row.status === "DST_SKIPPED"
          ? ["DST_SKIPPED"]
          : row.status === "DST_CHOICE_REQUIRED"
            ? ["DST_CHOICE_REQUIRED"]
            : [],
    conflicts: [],
    studentConflicts: 0,
  }));
  timed.forEach(({ row, index }, position) => {
    const target = rows[index]!;
    const idx = position + 1;
    for (const hit of hits.filter((item) => item.idx === idx)) {
      const draft = hit.status === "DRAFT";
      target.conflicts.push({
        code: hit.code,
        classCode: hit.classCode,
        className: hit.className,
        startsAt: hit.startsAt.toISOString(),
        endsAt: hit.endsAt.toISOString(),
        draft,
      });
      const flag = draft ? "DRAFT_CONFLICT" : "CONFLICT";
      if (!target.flags.includes(flag)) target.flags.push(flag);
    }
    if (within.has(position) && !target.flags.includes("CONFLICT"))
      target.flags.push("CONFLICT");
    if (
      !target.flags.includes("CONFLICT") &&
      gaps.some((gap) => gap.idx === idx)
    )
      target.flags.push("GAP_WARNING");
    const count = students.get(idx) ?? 0;
    if (count > 0) {
      target.studentConflicts = count;
      target.flags.push("STUDENT_CONFLICT");
    }
    if (row.startsAt!.getTime() < input.now.getTime())
      target.flags.push("PAST");
  });

  const lessonCount = rows.filter(
    (row) => row.startsAt || row.flags.includes("DST_CHOICE_REQUIRED"),
  ).length;
  const last = timed[timed.length - 1]?.row.startsAt;
  const blocking = {
    dstRequired: rows.filter((row) => row.flags.includes("DST_CHOICE_REQUIRED"))
      .length,
    past: rows.filter((row) => row.flags.includes("PAST")).length,
    conflicts: rows.filter((row) => row.flags.includes("CONFLICT")).length,
    batchExceeded: truncated || lessonCount > perBatch,
    classExceeded:
      existing + lessonCount > settings["schedule.max_lessons_per_class"],
    horizonExceeded:
      !open && Boolean(last && last.getTime() > horizon.getTime()),
  };
  const hash = previewHash({
    timezone: input.timezone,
    rule: input.rule,
    localStartDate: input.localStartDate,
    rows: rows.map((row) => [
      row.localDate,
      row.startLocal,
      row.startsAt,
      row.endsAt,
      row.flags.filter((flag) => flag !== "PAST"),
    ]),
  });
  return {
    timezone: input.timezone,
    rows,
    lessonCount,
    blocking,
    limits: {
      perBatch,
      perClass: settings["schedule.max_lessons_per_class"],
      existing,
      horizonMonths,
    },
    hash,
    expanded,
  };
}

async function classForSchedule(tx: Tx, workspaceId: string, classId: string) {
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
      plannedWeekdays: true,
      plannedStartTime: true,
      plannedEndTime: true,
      plannedDayTimes: true,
      plannedSessions: true,
      expectedStart: true,
      expectedEnd: true,
    },
  });
  if (!row) throw m02Error("CLASS_NOT_FOUND", undefined, 404);
  return row;
}

function publicPreview(preview: PreviewResult) {
  const { expanded: _expanded, ...rest } = preview;
  void _expanded;
  return rest;
}

/** Xem trước lịch lặp, không ghi DB (SCHEDULE-023). */
export async function previewSchedule(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = schedulePreviewSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await classForSchedule(tx, workspaceId, classId);
      const preview = await computePreview(tx, {
        workspaceId,
        classroom,
        localStartDate: input.localStartDate,
        rule: input.rule,
        timezone: input.timezone ?? classroom.timezone,
        viewerTimezone: input.viewerTimezone,
        now: await dbNow(tx),
      });
      return publicPreview(preview);
    },
  );
}

/**
 * Ghi các buổi của một chuỗi (dùng khi tạo chuỗi và khi job sinh thêm cho lịch
 * liên tục). Dòng trùng buổi đã công bố luôn ở dạng nháp.
 */
export async function insertLessons(
  tx: Tx,
  input: {
    actorId: string;
    workspaceId: string;
    classroom: Pick<
      Awaited<ReturnType<typeof classForSchedule>>,
      | "id"
      | "mode"
      | "location"
      | "meetingUrlCipher"
      | "meetingUrlKeyVer"
      | "meetingProvider"
      | "meetSpaceName"
      | "meetOwnerEmail"
    >;
    recurrenceId: string;
    timezone: string;
    title: string | null;
    rows: Array<{ row: ExpandedRow; flags: readonly PreviewFlag[] }>;
    publish: boolean;
    pastReason: string | null;
    now: Date;
  },
) {
  const { classroom, workspaceId, now } = input;
  const timed = input.rows;
  const actor = { id: input.actorId };
  const codes = await nextLessonCodes(tx, classroom.id, timed.length);
  const publishable = (flags: readonly PreviewFlag[]) =>
    input.publish && !flags.includes("CONFLICT");
  const lessons = await tx.lesson.createManyAndReturn({
    data: timed.map(({ row, flags }, index) => ({
      workspaceId,
      classId: classroom.id,
      recurrenceId: input.recurrenceId,
      code: codes[index]!,
      title: input.title,
      startsAt: row.startsAt!,
      endsAt: row.endsAt!,
      timezone: input.timezone,
      localOrigin: {
        localDate: row.localDate,
        startLocal: row.startLocal,
        endLocal: row.endLocal!,
        ...(row.dstChoice ? { dstChoice: row.dstChoice } : {}),
      },
      mode: classroom.mode,
      location: classroom.location,
      meetingUrlCipher: classroom.meetingUrlCipher,
      meetingUrlKeyVer: classroom.meetingUrlKeyVer,
      // Kế thừa nguồn link cùng cipher (ADR 0008 quyết định 7).
      ...(classroom.meetingUrlCipher
        ? {
            meetingProvider: classroom.meetingProvider,
            meetSpaceName: classroom.meetSpaceName,
            meetOwnerEmail: classroom.meetOwnerEmail,
          }
        : {}),
      kind: "REGULAR" as const,
      status: publishable(flags) ? ("SCHEDULED" as const) : ("DRAFT" as const),
      publishedAt: publishable(flags) ? now : null,
      pastCreationReason: flags.includes("PAST") ? input.pastReason : null,
      createdById: actor.id,
      version: publishable(flags) ? 1 : 0,
    })),
  });
  await tx.lessonRevision.createMany({
    data: lessons.flatMap((lesson) => [
      {
        workspaceId,
        lessonId: lesson.id,
        version: 0,
        kind: "CREATED" as const,
        scope: "BULK" as const,
        reason: lesson.pastCreationReason,
        actorId: actor.id,
      },
      ...(lesson.status === "SCHEDULED"
        ? [
            {
              workspaceId,
              lessonId: lesson.id,
              version: 1,
              kind: "PUBLISHED" as const,
              scope: "BULK" as const,
              actorId: actor.id,
            },
          ]
        : []),
    ]),
  });
  return lessons;
}

/**
 * Ghi chuỗi + buổi trong transaction đã khóa. Dòng trùng buổi đã công bố
 * (hoặc trùng nhau trong lô) vẫn tạo ở dạng nháp khi `publish` (mục 8.3).
 */
async function insertSchedule(
  tx: Tx,
  input: {
    actor: M02Actor;
    workspaceId: string;
    classroom: Awaited<ReturnType<typeof classForSchedule>>;
    localStartDate: string;
    rule: RecurrenceRule;
    timezone: string;
    preview: PreviewResult;
    publish: boolean;
    pastReason: string | null;
    title: string | null;
    now: Date;
  },
) {
  const { preview, classroom, workspaceId, actor, now } = input;
  const timed = preview.expanded
    .map((row, index) => ({ row, flags: preview.rows[index]!.flags }))
    .filter(({ row }) => row.startsAt && row.endsAt);
  if (timed.length === 0)
    throw m03Error("LESSON_STATE_INVALID", { reason: "EMPTY_SCHEDULE" });

  // Lịch liên tục: ghi mốc đã sinh để job hằng ngày nối tiếp đúng chỗ.
  const generatedThrough = isOpenRule(input.rule)
    ? preview.expanded.reduce<string | null>(
        (last, row) => (!last || row.localDate > last ? row.localDate : last),
        null,
      )
    : null;
  const recurrence = await tx.recurrence.create({
    data: {
      workspaceId,
      classId: classroom.id,
      timezone: input.timezone,
      localStartDate: new Date(`${input.localStartDate}T00:00:00.000Z`),
      rule: input.rule as unknown as Prisma.InputJsonObject,
      createdById: actor.id,
      generatedThrough: generatedThrough
        ? new Date(`${generatedThrough}T00:00:00.000Z`)
        : null,
    },
  });
  const lessons = await insertLessons(tx, {
    actorId: actor.id,
    workspaceId,
    classroom,
    recurrenceId: recurrence.id,
    timezone: input.timezone,
    title: input.title,
    rows: timed,
    publish: input.publish,
    pastReason: input.pastReason,
    now,
  });
  await emitScheduleEvent(tx, {
    actor,
    workspaceId,
    event: M03_EVENTS.recurrenceCreated,
    classId: classroom.id,
    lessonIds: lessons.map((lesson) => lesson.id),
    targetType: "Recurrence",
    targetId: recurrence.id,
    dedupe: recurrence.id,
    extra: { recurrenceId: recurrence.id, count: lessons.length },
    outbox: false,
  });
  const published = lessons.filter((lesson) => lesson.status === "SCHEDULED");
  if (published.length > 0)
    await emitScheduleEvent(tx, {
      actor,
      workspaceId,
      event: M03_EVENTS.lessonsPublished,
      classId: classroom.id,
      lessonIds: published.map((lesson) => lesson.id),
      dedupe: `${recurrence.id}:create`,
    });
  return {
    recurrenceId: recurrence.id,
    created: lessons.length,
    published: published.length,
    drafts: lessons.length - published.length,
  };
}

function assertPreviewAllowed(
  preview: PreviewResult,
  input: { pastReason?: string | null },
) {
  if (preview.blocking.dstRequired > 0)
    throw m03Error("DST_CHOICE_REQUIRED", {
      dates: preview.rows
        .filter((row) => row.flags.includes("DST_CHOICE_REQUIRED"))
        .map((row) => ({
          localDate: row.localDate,
          startLocal: row.startLocal,
          dst: row.dst,
        })),
    });
  if (preview.blocking.batchExceeded || preview.blocking.classExceeded)
    throw m03Error("LESSON_LIMIT_REACHED", { limits: preview.limits });
  if (preview.blocking.horizonExceeded)
    throw m03Error("LESSON_HORIZON_EXCEEDED", {
      horizonMonths: preview.limits.horizonMonths,
    });
  if (preview.blocking.past > 0 && !input.pastReason)
    throw m03Error("PAST_REASON_REQUIRED", { count: preview.blocking.past });
}

/** Tạo lịch lặp (mặc định nháp; tùy chọn công bố ngay — mục 8.3/8.4). */
export async function createSchedule(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
  options?: IdempotencyOptions,
) {
  idSchema.parse(classId);
  const input = scheduleCreateSchema.parse(rawInput);
  return withIdempotency(
    {
      actorId: actor.id,
      operation: "m03.schedule.create",
      key: options?.idempotencyKey,
      payload: { classId, input },
    },
    (guard) => createScheduleOnce(actor, classId, input, guard),
  );
}

function createScheduleOnce(
  actor: M02Actor,
  classId: string,
  input: z.infer<typeof scheduleCreateSchema>,
  guard: IdempotencyGuard,
) {
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      guard(tx, () =>
        lockClass(tx, workspaceId, [classId], async (lock) => {
          const classroom = await classForSchedule(tx, workspaceId, classId);
          if (classroom.status !== "DRAFT" && classroom.status !== "ACTIVE")
            throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_STATE" });
          if (input.publish && classroom.status !== "ACTIVE")
            throw m03Error("LESSON_STATE_INVALID", {
              reason: "CLASS_NOT_ACTIVE",
            });
          const timezone = input.timezone ?? classroom.timezone;
          const preview = await computePreview(tx, {
            workspaceId,
            classroom,
            localStartDate: input.localStartDate,
            rule: input.rule,
            timezone,
            viewerTimezone: input.viewerTimezone,
            now: lock.now,
          });
          if (preview.hash !== input.previewHash)
            throw m03Error("PREVIEW_STALE");
          assertPreviewAllowed(preview, input);
          return insertSchedule(tx, {
            actor,
            workspaceId,
            classroom,
            localStartDate: input.localStartDate,
            rule: input.rule,
            timezone,
            preview,
            publish: input.publish,
            pastReason: input.pastReason ?? null,
            title: input.title ?? null,
            now: lock.now,
          });
        }),
      ),
    ),
  );
}

/**
 * Q10 "Lưu và tạo lịch học" (mục 8.12): sinh buổi NHÁP từ lịch dự kiến của lớp
 * vừa tạo. Cần chọn DST, có buổi đã qua hoặc vượt giới hạn → không sinh, trả
 * `NEEDS_REVIEW` để giáo viên xử lý ở tab Lịch học.
 */
export async function createScheduleFromPlan(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return mapScheduleErrors(() =>
    teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
      lockClass(tx, workspaceId, [classId], async (lock) => {
        const classroom = await classForSchedule(tx, workspaceId, classId);
        if (classroom.status !== "DRAFT" && classroom.status !== "ACTIVE")
          throw m03Error("LESSON_STATE_INVALID", { reason: "CLASS_STATE" });
        const planned = ruleFromPlannedSchedule({
          plannedWeekdays: classroom.plannedWeekdays,
          plannedStartTime: classroom.plannedStartTime,
          plannedEndTime: classroom.plannedEndTime,
          plannedDayTimes: classroom.plannedDayTimes,
          plannedSessions: classroom.plannedSessions,
          expectedStart:
            classroom.expectedStart?.toISOString().slice(0, 10) ?? null,
          expectedEnd:
            classroom.expectedEnd?.toISOString().slice(0, 10) ?? null,
        });
        if (!planned)
          return { status: "NEEDS_REVIEW" as const, reason: "PLAN_INCOMPLETE" };
        const already = await tx.lesson.count({
          where: { workspaceId, classId },
        });
        if (already > 0)
          return { status: "NEEDS_REVIEW" as const, reason: "HAS_LESSONS" };
        const preview = await computePreview(tx, {
          workspaceId,
          classroom,
          localStartDate: planned.localStartDate,
          rule: planned.rule,
          timezone: classroom.timezone,
          now: lock.now,
        });
        const b = preview.blocking;
        if (
          b.dstRequired > 0 ||
          b.past > 0 ||
          b.batchExceeded ||
          b.classExceeded ||
          b.horizonExceeded ||
          preview.lessonCount === 0
        )
          return {
            status: "NEEDS_REVIEW" as const,
            reason:
              b.dstRequired > 0
                ? "DST_CHOICE_REQUIRED"
                : b.past > 0
                  ? "PAST"
                  : preview.lessonCount === 0
                    ? "EMPTY"
                    : "LIMIT",
          };
        const result = await insertSchedule(tx, {
          actor,
          workspaceId,
          classroom,
          localStartDate: planned.localStartDate,
          rule: planned.rule,
          timezone: classroom.timezone,
          preview,
          publish: false,
          pastReason: null,
          title: null,
          now: lock.now,
        });
        return { status: "CREATED" as const, ...result };
      }),
    ),
  );
}

/** Quy tắc gợi ý từ lịch dự kiến (để mở sẵn dialog tạo lịch). */
export async function plannedScheduleDefaults(
  actor: M02Actor,
  classId: string,
) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await classForSchedule(tx, workspaceId, classId);
      return {
        timezone: classroom.timezone,
        planned: ruleFromPlannedSchedule({
          plannedWeekdays: classroom.plannedWeekdays,
          plannedStartTime: classroom.plannedStartTime,
          plannedEndTime: classroom.plannedEndTime,
          plannedDayTimes: classroom.plannedDayTimes,
          plannedSessions: classroom.plannedSessions,
          expectedStart:
            classroom.expectedStart?.toISOString().slice(0, 10) ?? null,
          expectedEnd:
            classroom.expectedEnd?.toISOString().slice(0, 10) ?? null,
        }),
      };
    },
  );
}
