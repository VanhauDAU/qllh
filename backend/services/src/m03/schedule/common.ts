/**
 * Phần dùng chung của module lịch học (thiết kế M03 mục 8.3–8.5).
 * Thứ tự khóa: Workspace → Classroom (withCapacityLock của M02) → đọc giờ DB →
 * kiểm tra lại → ghi. Exclusion `lesson_no_overlap` là lưới an toàn cuối.
 */
import { createHash } from "node:crypto";
import { Prisma } from "@qllh/database";
import type {
  LessonChangeScope,
  LessonLocalOrigin,
  LessonStatus,
} from "@qllh/domain";
import { writeAudit, writeOutbox } from "../../m01/shared";
import {
  decryptField,
  withCapacityLock,
  type CapacityLock,
  type M02Actor,
} from "../../m02/shared";
import { signalClassChanged } from "../../m04/shared/live-sync";
import {
  isLessonOverlapViolation,
  m03Error,
  M03_EVENTS,
  mapM03UniqueViolation,
  type M03Event,
} from "../shared";

export type Tx = Prisma.TransactionClient;

export type LessonRow = Prisma.LessonGetPayload<object>;

export const lessonOrder = [
  { startsAt: "asc" },
  { id: "asc" },
] satisfies Prisma.LessonOrderByWithRelationInput[];

/** DTO buổi học cho giáo viên chủ workspace: có link đầy đủ (Q13). */
export function teacherLesson(row: LessonRow) {
  const {
    meetingUrlCipher,
    meetingUrlKeyVer: _keyVersion,
    workspaceId: _workspaceId,
    meetSpaceName: _spaceName,
    ...safe
  } = row;
  void _keyVersion;
  void _workspaceId;
  void _spaceName;
  return {
    ...safe,
    localOrigin: row.localOrigin as LessonLocalOrigin,
    meetingUrl: meetingUrlCipher ? decryptField(meetingUrlCipher) : null,
  };
}
export type TeacherLesson = ReturnType<typeof teacherLesson>;

/** Khóa workspace + lớp và đọc giờ DB; lớp phải thuộc workspace. */
export function lockClass<T>(
  tx: Tx,
  workspaceId: string,
  classIds: readonly string[],
  work: (lock: CapacityLock) => Promise<T>,
) {
  return withCapacityLock(tx, { workspaceId, classIds }, work);
}

/** Chạy lệnh ghi lịch; đổi lỗi ràng buộc DB thành mã nghiệp vụ. */
export async function mapScheduleErrors<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (isLessonOverlapViolation(error)) throw m03Error("LESSON_OVERLAP");
    throw mapM03UniqueViolation(error) ?? error;
  }
}

export async function findLesson(tx: Tx, workspaceId: string, id: string) {
  const row = await tx.lesson.findFirst({ where: { workspaceId, id } });
  if (!row) throw m03Error("LESSON_NOT_FOUND");
  return row;
}

/** Khóa hàng Lesson (sau khi đã khóa workspace/lớp) và kiểm tra version. */
export async function lockLessons(
  tx: Tx,
  workspaceId: string,
  ids: readonly string[],
) {
  if (ids.length === 0) return new Map<string, LessonRow>();
  await tx.$queryRaw`
    SELECT id FROM "Lesson"
    WHERE "workspaceId" = ${workspaceId} AND id IN (${Prisma.join([...ids])})
    ORDER BY id FOR UPDATE`;
  const rows = await tx.lesson.findMany({
    where: { workspaceId, id: { in: [...ids] } },
  });
  return new Map(rows.map((row) => [row.id, row]));
}

export function assertLessonVersion(row: LessonRow, expected: number) {
  if (row.version !== expected)
    throw m03Error("LESSON_STATE_INVALID", {
      reason: "STALE_VERSION",
      expected,
      actual: row.version,
    });
}

export type TimeRange = { startsAt: Date; endsAt: Date };

export type OverlapHit = {
  idx: number;
  id: string;
  code: string;
  classId: string;
  classCode: string;
  className: string;
  status: LessonStatus;
  startsAt: Date;
  endsAt: Date;
};

/**
 * Buổi trong workspace giao với từng khoảng (nửa mở). `padMinutes` > 0 để tìm
 * buổi quá sát (cảnh báo khoảng nghỉ, SCHEDULE-021). `idx` bắt đầu từ 1.
 */
export async function findOverlaps(
  tx: Tx,
  input: {
    workspaceId: string;
    ranges: readonly TimeRange[];
    statuses: readonly LessonStatus[];
    excludeIds?: readonly string[];
    padMinutes?: number;
  },
) {
  if (input.ranges.length === 0) return [] as OverlapHit[];
  const starts = input.ranges.map((range) => range.startsAt);
  const ends = input.ranges.map((range) => range.endsAt);
  const pad = input.padMinutes ?? 0;
  const exclude = [...(input.excludeIds ?? []), ""];
  return tx.$queryRaw<OverlapHit[]>`
    SELECT r.i::integer AS idx, l.id, l.code, l."classId", c.code AS "classCode",
      c.name AS "className", l.status, l."startsAt", l."endsAt"
    FROM unnest(${starts}::timestamptz[], ${ends}::timestamptz[]) WITH ORDINALITY AS r(s, e, i)
    JOIN "Lesson" l ON l."workspaceId" = ${input.workspaceId}
      AND l.status::text = ANY(${[...input.statuses]}::text[])
      AND tstzrange(l."startsAt", l."endsAt", '[)')
        && tstzrange(r.s - make_interval(mins => ${pad}::integer), r.e + make_interval(mins => ${pad}::integer), '[)')
    JOIN "Classroom" c ON c.id = l."classId"
    WHERE NOT (l.id = ANY(${exclude}::text[]))
    ORDER BY r.i, l."startsAt"`;
}

/** Số học viên của lớp bị trùng với buổi ở lớp khác (không nêu lớp — SCHEDULE-022). */
export async function studentConflicts(
  tx: Tx,
  classId: string,
  ranges: readonly TimeRange[],
) {
  if (ranges.length === 0) return new Map<number, number>();
  const rows = await tx.$queryRaw<Array<{ idx: number; students: number }>>`
    SELECT idx, students FROM teacher_student_conflicts(${classId},
      ${ranges.map((range) => range.startsAt)}::timestamptz[],
      ${ranges.map((range) => range.endsAt)}::timestamptz[])`;
  return new Map(rows.map((row) => [row.idx, row.students]));
}

/** Hai khoảng trong cùng lô giao nhau (trước khi ghi). */
export function overlapsWithin(ranges: readonly TimeRange[]) {
  const sorted = ranges
    .map((range, index) => ({ ...range, index }))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const hits = new Set<number>();
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1]!;
    const current = sorted[i]!;
    if (current.startsAt.getTime() < previous.endsAt.getTime()) {
      hits.add(previous.index);
      hits.add(current.index);
    }
  }
  return hits;
}

/** Ném LESSON_OVERLAP kèm danh sách buổi trùng (mã, lớp, giờ) nếu có. */
export async function assertNoOverlap(
  tx: Tx,
  workspaceId: string,
  ranges: readonly TimeRange[],
  excludeIds: readonly string[],
) {
  if (overlapsWithin(ranges).size > 0)
    throw m03Error("LESSON_OVERLAP", { within: true });
  const hits = await findOverlaps(tx, {
    workspaceId,
    ranges,
    statuses: ["SCHEDULED", "COMPLETED"],
    excludeIds,
  });
  if (hits.length > 0)
    throw m03Error("LESSON_OVERLAP", {
      conflicts: hits.slice(0, 20).map((hit) => ({
        code: hit.code,
        classCode: hit.classCode,
        className: hit.className,
        startsAt: hit.startsAt.toISOString(),
        endsAt: hit.endsAt.toISOString(),
      })),
    });
}

/** Ảnh chụp buổi cho revision: chỉ cờ link, không link/cipher (SCHEDULE-056). */
export function revisionSnapshot(row: LessonRow) {
  return {
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    localOrigin: row.localOrigin,
    status: row.status,
    hiddenFromSchedule: row.hiddenFromSchedule,
    mode: row.mode,
    location: row.location,
    hasMeetingLink: row.meetingUrlCipher !== null,
    provider: row.meetingProvider,
    title: row.title,
  } as Prisma.InputJsonObject;
}

export async function writeRevision(
  tx: Tx,
  input: {
    workspaceId: string;
    lesson: LessonRow;
    kind: Prisma.LessonRevisionCreateInput["kind"];
    scope?: LessonChangeScope | null;
    before?: LessonRow | null;
    reason?: string | null;
    actorId: string;
    linkChanged?: boolean;
  },
) {
  await tx.lessonRevision.create({
    data: {
      workspaceId: input.workspaceId,
      lessonId: input.lesson.id,
      version: input.lesson.version,
      kind: input.kind,
      scope: input.scope ?? null,
      before: input.before ? revisionSnapshot(input.before) : undefined,
      after: {
        ...(revisionSnapshot(input.lesson) as Record<string, unknown>),
        ...(input.linkChanged ? { linkChanged: true } : {}),
      } as Prisma.InputJsonObject,
      reason: input.reason ?? null,
      actorId: input.actorId,
    },
  });
}

/** Audit + outbox cho một sự kiện lịch. Payload chỉ ID/số/thời điểm. */
export async function emitScheduleEvent(
  tx: Tx,
  input: {
    actor: M02Actor;
    workspaceId: string;
    event: M03Event;
    classId: string;
    lessonIds: readonly string[];
    targetType?: string;
    targetId?: string;
    dedupe: string;
    extra?: Record<string, unknown>;
    reason?: string | null;
    outbox?: boolean;
  },
) {
  await writeAudit(tx, {
    actorId: input.actor.id,
    action: input.event,
    targetType: input.targetType ?? "Lesson",
    targetId: input.targetId ?? input.lessonIds[0],
    workspaceId: input.workspaceId,
    after: {
      classId: input.classId,
      lessonIds: [...input.lessonIds],
      ...input.extra,
    },
    reason: input.reason ?? undefined,
    requestId: input.actor.requestId,
  });
  await signalClassChanged(
    tx,
    "schedule_changed",
    input.workspaceId,
    input.classId,
    input.actor.id,
  );
  if (input.outbox === false) return;
  await writeOutbox(tx, {
    type: input.event,
    dedupeKey: `${input.event}:${input.dedupe}`,
    payload: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      lessonIds: [...input.lessonIds],
      ...input.extra,
    },
  });
}

/**
 * Khóa ngắn, cố định 64 ký tự cho một tập buổi, dùng trong khóa dedupe outbox.
 * Cột `OutboxEvent.dedupeKey` chỉ dài 191 ký tự: nối thẳng ID các buổi sẽ vượt
 * giới hạn khi công bố từ 4 buổi trở lên.
 */
export function lessonSetKey(lessonIds: readonly string[]) {
  return createHash("sha256")
    .update([...lessonIds].sort().join(","))
    .digest("hex");
}

/** Hash xem trước: đổi dữ liệu (lịch, buổi trùng, ngày nghỉ) thì hash đổi. */
export function previewHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

/** Ngày nghỉ trả cho giáo viên: ngày địa phương "YYYY-MM-DD", tên, phạm vi. */
export function holidayDto(row: {
  id: string;
  workspaceId: string | null;
  date: Date;
  name: string;
}) {
  return {
    id: row.id,
    date: row.date.toISOString().slice(0, 10),
    name: row.name,
    scope: row.workspaceId ? ("WORKSPACE" as const) : ("SYSTEM" as const),
  };
}
export type HolidayDto = ReturnType<typeof holidayDto>;

/**
 * Ngày nghỉ (hệ thống + workspace) trong khoảng ngày địa phương [from, to],
 * xếp theo ngày. Một ngày có cả hai phạm vi thì giữ cả hai (hiện cả hai tên).
 */
export async function listHolidaysBetween(
  tx: Tx,
  workspaceId: string,
  from: string,
  to: string,
) {
  if (from > to) return [];
  const rows = await tx.holiday.findMany({
    where: {
      OR: [{ workspaceId: null }, { workspaceId }],
      date: {
        gte: new Date(`${from}T00:00:00.000Z`),
        lte: new Date(`${to}T00:00:00.000Z`),
      },
    },
    select: { id: true, workspaceId: true, date: true, name: true },
    orderBy: [{ date: "asc" }, { id: "asc" }],
  });
  return rows.map(holidayDto);
}

/** Tập ngày nghỉ (hệ thống + workspace) trong khoảng ngày địa phương. */
export async function loadHolidays(
  tx: Tx,
  workspaceId: string,
  from: string,
  to: string,
) {
  const rows = await listHolidaysBetween(tx, workspaceId, from, to);
  return new Set(rows.map((row) => row.date));
}

/**
 * Khoảng ngày địa phương phủ mọi múi giờ cho khoảng thời điểm [from, to):
 * nới một ngày mỗi phía (UTC−12…+14) để không sót ngày nghỉ của lớp ở
 * múi giờ khác người xem.
 */
export function localDateSpan(from: Date, to: Date) {
  const DAY = 86_400_000;
  return {
    from: new Date(from.getTime() - DAY).toISOString().slice(0, 10),
    to: new Date(to.getTime() + DAY).toISOString().slice(0, 10),
  };
}

/** Tổng buổi còn hiệu lực của lớp (tính giới hạn mỗi lớp — SCHEDULE-008). */
export function liveLessonCount(tx: Tx, workspaceId: string, classId: string) {
  return tx.lesson.count({
    where: { workspaceId, classId, status: { not: "CANCELLED" } },
  });
}

export function addMonths(date: Date, months: number) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
}

export { M03_EVENTS };
