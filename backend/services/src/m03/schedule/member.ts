/**
 * Lịch của học viên, vào lớp và `.ics` (thiết kế M03 mục 8.5, 12.2; M03-D08,
 * D10). Học viên không đọc bảng Lesson: chỉ qua `member_lessons` /
 * `member_lesson_join`. DTO whitelist cột; không bao giờ trả link họp, ghi chú
 * riêng, lý do tạo buổi quá khứ hay danh sách bạn học.
 */
import { z } from "zod";
import { studentTransaction } from "@qllh/database";
import { DomainError, memberLessonQuerySchema } from "@qllh/domain";
import type { M01Actor } from "../../m01/shared";
import { decryptField } from "../../m02/shared";
import {
  memberLessonJoin,
  memberLessons,
  memberScheduleLessons,
  memberTransaction,
  readM03Settings,
  type JoinOutcome,
  type MemberLessonRow,
} from "../shared";
import type { Tx } from "./common";

type StudentActor = M01Actor & { email: string };
const idSchema = z.string().min(1);
const DAY = 86_400_000;

function requireStudent(actor: M01Actor) {
  if (actor.role !== "STUDENT")
    throw new DomainError("FORBIDDEN", undefined, 403);
}

async function clock(tx: Tx) {
  const [row] = await tx.$queryRaw<Array<{ now: Date }>>`
    SELECT clock_timestamp() AS now`;
  return row!.now;
}

async function classLabels(tx: Tx, classIds: readonly string[]) {
  if (classIds.length === 0)
    return new Map<
      string,
      { code: string; name: string; workspaceName: string }
    >();
  const rows = await tx.classroom.findMany({
    where: { id: { in: [...new Set(classIds)] } },
    select: {
      id: true,
      code: true,
      name: true,
      workspace: { select: { name: true } },
    },
  });
  return new Map(
    rows.map((row) => [
      row.id,
      { code: row.code, name: row.name, workspaceName: row.workspace.name },
    ]),
  );
}

/** Whitelist cột trả cho học viên (test DTO kiểm tra đúng tập khóa này). */
export const memberLessonKeys = [
  "id",
  "code",
  "classId",
  "classCode",
  "className",
  "workspaceName",
  "membershipId",
  "membershipStatus",
  "title",
  "startsAt",
  "endsAt",
  "timezone",
  "mode",
  "location",
  "hasMeetingLink",
  "kind",
  "status",
  "cancelReason",
  "conflict",
] as const;

function memberLessonDto(
  row: MemberLessonRow,
  labels: Map<string, { code: string; name: string; workspaceName: string }>,
  conflict: boolean,
) {
  const label = labels.get(row.classId);
  return {
    id: row.id,
    code: row.code,
    classId: row.classId,
    classCode: label?.code ?? "",
    className: label?.name ?? "",
    workspaceName: label?.workspaceName ?? "",
    membershipId: row.membershipId,
    membershipStatus: row.membershipStatus,
    title: row.title,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    timezone: row.timezone,
    mode: row.mode,
    location: row.location,
    hasMeetingLink: row.hasMeetingLink,
    kind: row.kind,
    status: row.status,
    cancelReason: row.cancelReason,
    conflict,
  };
}
export type MemberLesson = ReturnType<typeof memberLessonDto>;

/** Buổi của chính học viên trùng nhau giữa các lớp/workspace (SCHEDULE-022/054). */
function conflictIds(rows: readonly MemberLessonRow[]) {
  const live = rows
    .filter((row) => row.status === "SCHEDULED")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const hits = new Set<string>();
  for (let i = 0; i < live.length; i += 1)
    for (let j = i + 1; j < live.length; j += 1) {
      if (live[j]!.startsAt.getTime() >= live[i]!.endsAt.getTime()) break;
      if (live[j]!.classId === live[i]!.classId) continue;
      hits.add(live[i]!.id);
      hits.add(live[j]!.id);
    }
  return hits;
}

async function loadMemberLessons(
  tx: Tx,
  from: Date,
  to: Date,
  { includeHidden = false } = {},
) {
  const rows = await (includeHidden ? memberLessons : memberScheduleLessons)(
    tx,
    from,
    to,
  );
  const labels = await classLabels(
    tx,
    rows.map((row) => row.classId),
  );
  const conflicts = conflictIds(rows);
  return rows.map((row) => memberLessonDto(row, labels, conflicts.has(row.id)));
}

/** Lịch tổng hợp của học viên trong khoảng (≤ 400 ngày). */
export async function memberCalendar(actor: StudentActor, rawQuery: unknown) {
  requireStudent(actor);
  const query = memberLessonQuerySchema.parse(rawQuery);
  return studentTransaction(actor, async (tx) => {
    const settings = await readM03Settings(tx, [
      "schedule.join_open_before_minutes",
      "schedule.join_close_after_minutes",
    ]);
    return {
      now: await clock(tx),
      joinOpenBeforeMinutes: settings["schedule.join_open_before_minutes"],
      joinCloseAfterMinutes: settings["schedule.join_close_after_minutes"],
      lessons: await loadMemberLessons(
        tx,
        new Date(query.from),
        new Date(query.to),
      ),
    };
  });
}

/** Buổi kế tiếp còn vào được (đang diễn ra hoặc sắp tới) của membership ACTIVE. */
export async function memberNextLesson(actor: StudentActor) {
  requireStudent(actor);
  return studentTransaction(actor, async (tx) => {
    const now = await clock(tx);
    const settings = await readM03Settings(tx, [
      "schedule.join_open_before_minutes",
      "schedule.join_close_after_minutes",
    ]);
    const closeAfter = settings["schedule.join_close_after_minutes"] * 60_000;
    const lessons = await loadMemberLessons(
      tx,
      new Date(now.getTime() - DAY),
      new Date(now.getTime() + 60 * DAY),
    );
    const next =
      lessons.find(
        (lesson) =>
          lesson.status === "SCHEDULED" &&
          lesson.membershipStatus === "ACTIVE" &&
          lesson.endsAt.getTime() + closeAfter > now.getTime(),
      ) ?? null;
    return {
      now,
      joinOpenBeforeMinutes: settings["schedule.join_open_before_minutes"],
      joinCloseAfterMinutes: settings["schedule.join_close_after_minutes"],
      lesson: next,
    };
  });
}

/** Lịch của một lớp trong chi tiết lớp của học viên (theo membership). */
export async function memberClassLessons(
  actor: StudentActor,
  membershipId: string,
) {
  requireStudent(actor);
  idSchema.parse(membershipId);
  return studentTransaction(actor, async (tx) => {
    const now = await clock(tx);
    const settings = await readM03Settings(tx, [
      "schedule.join_open_before_minutes",
      "schedule.join_close_after_minutes",
    ]);
    const lessons = (
      await loadMemberLessons(
        tx,
        new Date(now.getTime() - 200 * DAY),
        new Date(now.getTime() + 199 * DAY),
      )
    ).filter((lesson) => lesson.membershipId === membershipId);
    return {
      now,
      joinOpenBeforeMinutes: settings["schedule.join_open_before_minutes"],
      joinCloseAfterMinutes: settings["schedule.join_close_after_minutes"],
      lessons,
    };
  });
}

const joinEventOutcome: Partial<
  Record<
    JoinOutcome,
    "REDIRECTED" | "DENIED_WINDOW" | "DENIED_STATUS" | "NO_LINK"
  >
> = {
  ALLOWED: "REDIRECTED",
  NOT_OPEN: "DENIED_WINDOW",
  CLOSED: "DENIED_WINDOW",
  NO_LINK: "NO_LINK",
  ACCOUNT_INACTIVE: "DENIED_STATUS",
  WORKSPACE_INACTIVE: "DENIED_STATUS",
  CLASS_INACTIVE: "DENIED_STATUS",
  MEMBERSHIP_INACTIVE: "DENIED_STATUS",
  LESSON_INACTIVE: "DENIED_STATUS",
  IN_PERSON: "DENIED_STATUS",
};

/**
 * Bấm "Vào lớp" (SCHEDULE-042–046): kiểm tra bằng giờ DB, ghi LessonJoinEvent
 * (không phải điểm danh), trả URL đã giải mã CHỈ khi ALLOWED. Route trả 303
 * kèm `Cache-Control: no-store` và `Referrer-Policy: no-referrer`.
 */
export async function joinLesson(actor: StudentActor, lessonId: string) {
  requireStudent(actor);
  idSchema.parse(lessonId);
  const check = await studentTransaction(actor, (tx) =>
    memberLessonJoin(tx, lessonId),
  );
  const outcome = joinEventOutcome[check.outcome];
  if (outcome && check.membershipId)
    await memberTransaction(actor, check.membershipId, (scope) =>
      scope.tx.lessonJoinEvent.create({
        data: {
          workspaceId: scope.workspaceId,
          lessonId,
          membershipId: scope.membershipId,
          outcome,
        },
      }),
    );
  if (check.outcome === "ALLOWED" && check.cipher)
    return { outcome: check.outcome, url: decryptField(check.cipher) };
  return { outcome: check.outcome, url: null };
}

/** Trang chờ vào lớp: giải thích trạng thái, không ghi sự kiện, không có link. */
export async function lessonLobby(actor: StudentActor, lessonId: string) {
  requireStudent(actor);
  idSchema.parse(lessonId);
  return studentTransaction(actor, async (tx) => {
    const check = await memberLessonJoin(tx, lessonId);
    if (check.outcome === "NOT_FOUND") return null;
    const lesson = (
      await loadMemberLessons(
        tx,
        new Date(check.startsAt!.getTime() - 1000),
        new Date(check.startsAt!.getTime() + 1000),
        { includeHidden: true },
      )
    ).find((item) => item.id === lessonId);
    return {
      outcome: check.outcome,
      now: await clock(tx),
      opensAt: check.opensAt,
      closesAt: check.closesAt,
      startsAt: check.startsAt,
      endsAt: check.endsAt,
      timezone: check.timezone,
      mode: check.mode,
      location: check.location,
      lesson: lesson ?? null,
    };
  });
}

// ---------------------------------------------------------------------------
// .ics (SCHEDULE-055) — sinh tay theo RFC 5545, không link họp
// ---------------------------------------------------------------------------

function icsText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsTime(value: Date) {
  return value
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}

/** Gập dòng > 75 octet (RFC 5545 mục 3.1); không cắt giữa ký tự UTF-8. */
function fold(line: string) {
  const out: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (size + bytes > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  out.push(current);
  return out.join("\r\n ");
}

export function buildIcs(
  lessons: readonly MemberLesson[],
  input: { now: Date; baseUrl: string; calendarName: string },
) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//QLLH//Lich hoc//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(input.calendarName)}`,
  ];
  for (const lesson of lessons) {
    const summary = [lesson.className, lesson.code, lesson.title]
      .filter(Boolean)
      .join(" · ");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${lesson.id}@qllh`,
      `DTSTAMP:${icsTime(input.now)}`,
      `DTSTART:${icsTime(lesson.startsAt)}`,
      `DTEND:${icsTime(lesson.endsAt)}`,
      `SUMMARY:${icsText(summary)}`,
      `STATUS:${lesson.status === "CANCELLED" ? "CANCELLED" : "CONFIRMED"}`,
      `DESCRIPTION:${icsText(`${input.baseUrl}/hocvien/lop-hoc/${lesson.membershipId}`)}`,
    );
    if (lesson.mode === "IN_PERSON" && lesson.location)
      lines.push(`LOCATION:${icsText(lesson.location)}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}

/** Tệp `.ics` lịch của học viên: 30 ngày trước tới 365 ngày sau. */
export async function memberCalendarIcs(
  actor: StudentActor,
  input: { baseUrl: string; calendarName: string },
) {
  requireStudent(actor);
  return studentTransaction(actor, async (tx) => {
    const now = await clock(tx);
    const lessons = await loadMemberLessons(
      tx,
      new Date(now.getTime() - 30 * DAY),
      new Date(now.getTime() + 365 * DAY),
    );
    return buildIcs(lessons, { now, ...input });
  });
}
