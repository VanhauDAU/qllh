/**
 * Sweeper nhắc lịch M03 (thiết kế M03 mục 12.3, 14) — chạy mỗi 5 phút.
 *
 * - Học viên: trước giờ học 24 giờ (web + email) và 15 phút (web); chỉ
 *   membership ACTIVE; không nhắc buổi đã qua.
 * - Giáo viên: buổi trực tuyến thiếu link trước 60 phút; buổi trực tiếp thiếu
 *   địa điểm trước 24 giờ (chỉ web).
 * - Giáo viên: buổi đã bắt đầu 30 phút / 24 giờ mà chưa lưu điểm danh lần nào
 *   (`attendanceVersion = 0`; thiết kế mục 14, N22 — chỉ web).
 * - Workspace không `ACTIVE` (bị khóa): không nhắc gì (AT-005).
 *
 * Quét theo cửa sổ thời gian quanh mốc nhắc, tối đa 500 buổi/lượt/loại, mỗi
 * buổi một transaction riêng. `ReminderDispatch` (lessonId, kind, version,
 * userId) chặn trùng: chạy lại hoặc khôi phục từ backup không gửi hai lần.
 * Đổi giờ làm version tăng → buổi được nhắc lại theo giờ mới.
 */
import { createHash } from "node:crypto";
import type { Prisma } from "@qllh/database";

type ReminderKind = Prisma.ReminderDispatchCreateManyInput["kind"];
import { writeOutbox } from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import { M03_EVENTS } from "../shared/events";
import { readM03Settings } from "../shared/settings";
import {
  appUrl,
  classStudents,
  lessonFactsSelect,
  lessonPlace,
  lessonWhen,
  notify,
  payloadOf,
  scan,
  str,
  strings,
  system,
  workspaceOwner,
  type M03Email,
  type OutboxLike,
  type Tx,
} from "./common";

export type ReminderGroup =
  | "student_24h"
  | "student_15m"
  | "teacher_link_missing"
  | "teacher_location_missing"
  | "teacher_attendance_30m"
  | "teacher_attendance_24h";

/** Nhóm nhắc tính SAU giờ bắt đầu (điểm danh); các nhóm khác tính trước giờ học. */
const AFTER_START = new Set<ReminderGroup>([
  "teacher_attendance_30m",
  "teacher_attendance_24h",
]);

/** Bản ghi ReminderDispatch của mỗi nhóm (24 giờ: một dòng cho web, một cho email). */
const DISPATCH_KINDS: Record<ReminderGroup, ReminderKind[]> = {
  student_24h: ["STUDENT_24H_WEB", "STUDENT_24H_EMAIL"],
  student_15m: ["STUDENT_15M_WEB"],
  teacher_link_missing: ["TEACHER_LINK_MISSING"],
  teacher_location_missing: ["TEACHER_LOCATION_MISSING"],
  teacher_attendance_30m: ["TEACHER_ATTENDANCE_30M"],
  teacher_attendance_24h: ["TEACHER_ATTENDANCE_24H"],
};

const NOTIFY_KIND: Record<ReminderGroup, string> = {
  student_24h: "lesson_reminder",
  student_15m: "lesson_starting_soon",
  teacher_link_missing: "lesson_link_missing",
  teacher_location_missing: "lesson_location_missing",
  teacher_attendance_30m: "attendance_due",
  teacher_attendance_24h: "attendance_due",
};

/** Sweeper chạy mỗi 5 phút; cửa sổ 10 phút để lượt trễ không bỏ sót. */
export const REMINDER_WINDOW_MINUTES = 10;
const BATCH = 500;
const MINUTE = 60_000;

/**
 * Khoảng `startsAt` cần quét cho một mốc nhắc: (mốc − cửa sổ, mốc], không
 * bao giờ trước `now` (không nhắc buổi đã bắt đầu).
 */
export function reminderRange(now: Date, offsetMinutes: number) {
  const to = new Date(now.getTime() + offsetMinutes * MINUTE);
  const from = new Date(
    Math.max(now.getTime(), to.getTime() - REMINDER_WINDOW_MINUTES * MINUTE),
  );
  return { gt: from, lte: to };
}

/**
 * Khoảng `startsAt` cho nhắc sau giờ bắt đầu: (now − mốc − cửa sổ, now − mốc].
 * Chạy lại trong cửa sổ không gửi trùng nhờ `ReminderDispatch`.
 */
export function overdueRange(now: Date, offsetMinutes: number) {
  const to = new Date(now.getTime() - offsetMinutes * MINUTE);
  return {
    gt: new Date(to.getTime() - REMINDER_WINDOW_MINUTES * MINUTE),
    lte: to,
  };
}

type Candidate = { id: string; workspaceId: string };

async function candidates(
  requestId: string,
  group: ReminderGroup,
  range: { gt: Date; lte: Date },
): Promise<Candidate[]> {
  return scan(requestId, (tx) =>
    tx.lesson.findMany({
      where: AFTER_START.has(group)
        ? {
            status: { in: ["SCHEDULED", "COMPLETED"] },
            startsAt: range,
            attendanceVersion: 0,
          }
        : {
            status: "SCHEDULED",
            startsAt: range,
            ...(group === "teacher_link_missing"
              ? { mode: "ONLINE", meetingUrlCipher: null }
              : group === "teacher_location_missing"
                ? {
                    mode: "IN_PERSON",
                    OR: [{ location: null }, { location: "" }],
                  }
                : {}),
          },
      select: { id: true, workspaceId: true },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: BATCH,
    }),
  );
}

/** Người nhận hiện tại của một nhắc (đọc lại trạng thái trong workspace). */
async function recipients(
  tx: Tx,
  group: ReminderGroup,
  lesson: { workspaceId: string; classId: string },
) {
  if (group === "student_24h" || group === "student_15m")
    return classStudents(tx, lesson.workspaceId, lesson.classId, ["ACTIVE"]);
  const owner = await workspaceOwner(tx, lesson.workspaceId);
  return owner ? [owner] : [];
}

/** Workspace bị khóa (AT-005): giữ lịch nhưng dừng mọi nhắc. */
async function workspaceActive(tx: Tx, workspaceId: string) {
  const row = await tx.workspace.findUnique({
    where: { id: workspaceId },
    select: { status: true },
  });
  return row?.status === "ACTIVE";
}

/** Buổi còn cần nhắc theo nhóm (giáo viên có thể đã bổ sung link/địa điểm). */
function stillDue(
  group: ReminderGroup,
  lesson: {
    status: string;
    mode: string;
    location: string | null;
    hasLink: boolean;
    attendanceVersion: number;
  },
) {
  if (AFTER_START.has(group))
    return (
      (lesson.status === "SCHEDULED" || lesson.status === "COMPLETED") &&
      lesson.attendanceVersion === 0
    );
  if (lesson.status !== "SCHEDULED") return false;
  if (group === "teacher_link_missing")
    return lesson.mode === "ONLINE" && !lesson.hasLink;
  if (group === "teacher_location_missing")
    return lesson.mode === "IN_PERSON" && !lesson.location?.trim();
  return true;
}

async function remindLesson(
  requestId: string,
  group: ReminderGroup,
  candidate: Candidate,
) {
  return system(candidate.workspaceId, requestId, async (tx) => {
    const lesson = await tx.lesson.findFirst({
      where: { workspaceId: candidate.workspaceId, id: candidate.id },
      select: {
        id: true,
        workspaceId: true,
        classId: true,
        version: true,
        status: true,
        mode: true,
        location: true,
        startsAt: true,
        attendanceVersion: true,
      },
    });
    // Chỉ biết có link hay không; không đọc bản mã hóa vào bộ nhớ worker.
    const hasLink =
      lesson?.mode === "ONLINE"
        ? (await tx.lesson.count({
            where: {
              workspaceId: candidate.workspaceId,
              id: candidate.id,
              meetingUrlCipher: { not: null },
            },
          })) > 0
        : false;
    if (!lesson || !stillDue(group, { ...lesson, hasLink })) return 0;
    const now = await dbNow(tx);
    if (AFTER_START.has(group) ? lesson.startsAt > now : lesson.startsAt <= now)
      return 0;
    if (!(await workspaceActive(tx, lesson.workspaceId))) return 0;
    const kinds = DISPATCH_KINDS[group];
    const people = await recipients(tx, group, lesson);
    if (!people.length) return 0;
    const done = await tx.reminderDispatch.findMany({
      where: {
        workspaceId: lesson.workspaceId,
        lessonId: lesson.id,
        kind: kinds[0],
        lessonVersion: lesson.version,
        userId: { in: people.map((row) => row.userId) },
      },
      select: { userId: true },
    });
    const skip = new Set(done.map((row) => row.userId));
    const userIds = people
      .map((row) => row.userId)
      .filter((id) => !skip.has(id))
      .sort();
    if (!userIds.length) return 0;
    const batch = createHash("sha256")
      .update(userIds.join(","))
      .digest("hex")
      .slice(0, 16);
    const outbox = await writeOutbox(tx, {
      type: M03_EVENTS.lessonReminder,
      dedupeKey: `${M03_EVENTS.lessonReminder}:${lesson.id}:${group}:v${lesson.version}:${batch}`,
      payload: {
        workspaceId: lesson.workspaceId,
        classId: lesson.classId,
        lessonId: lesson.id,
        lessonVersion: lesson.version,
        group,
        userIds,
      },
    });
    await tx.reminderDispatch.createMany({
      data: kinds.flatMap((kind) =>
        userIds.map((userId) => ({
          workspaceId: lesson.workspaceId,
          lessonId: lesson.id,
          kind,
          lessonVersion: lesson.version,
          userId,
          outboxEventId: outbox.id,
        })),
      ),
      skipDuplicates: true,
    });
    return userIds.length;
  });
}

export type ReminderSweepResult = Record<
  ReminderGroup,
  { lessons: number; recipients: number; failed: number }
>;

/** `now` chỉ để test; mặc định lấy giờ database (quy ước M03 mục 5). */
export async function runM03ReminderSweep(
  at?: Date,
): Promise<ReminderSweepResult> {
  const { now, settings } = await scan("m03-reminders", async (tx) => ({
    now: at ?? (await dbNow(tx)),
    settings: await readM03Settings(tx, [
      "schedule.student_reminder_hours",
      "schedule.student_reminder_minutes",
    ]),
  }));
  const requestId = `m03-reminders:${now.toISOString()}`;
  const offsets: Record<ReminderGroup, number> = {
    student_24h: settings["schedule.student_reminder_hours"] * 60,
    student_15m: settings["schedule.student_reminder_minutes"],
    teacher_link_missing: 60,
    teacher_location_missing: 24 * 60,
    teacher_attendance_30m: 30,
    teacher_attendance_24h: 24 * 60,
  };
  const result = {} as ReminderSweepResult;
  for (const group of Object.keys(offsets) as ReminderGroup[]) {
    const summary = { lessons: 0, recipients: 0, failed: 0 };
    const rows = await candidates(
      requestId,
      group,
      AFTER_START.has(group)
        ? overdueRange(now, offsets[group])
        : reminderRange(now, offsets[group]),
    );
    for (const row of rows) {
      try {
        const sent = await remindLesson(requestId, group, row);
        if (sent > 0) {
          summary.lessons += 1;
          summary.recipients += sent;
        }
      } catch {
        // Trùng do hai lượt chạy song song (dedupe outbox/ReminderDispatch)
        // hoặc lỗi tạm thời: lượt sau thử lại, buổi khác vẫn được nhắc.
        summary.failed += 1;
      }
    }
    result[group] = summary;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Phát nhắc từ outbox
// ---------------------------------------------------------------------------

function isGroup(value: string): value is ReminderGroup {
  return value in DISPATCH_KINDS;
}

/** Đọc lại buổi và người nhận lúc phát; null nếu nhắc không còn ý nghĩa. */
async function reminderContext(tx: Tx, event: OutboxLike) {
  const payload = payloadOf(event);
  const group = str(payload.group);
  const workspaceId = str(payload.workspaceId);
  if (!isGroup(group) || !workspaceId) return null;
  const lesson = await tx.lesson.findFirst({
    where: { workspaceId, id: str(payload.lessonId) },
    select: {
      ...lessonFactsSelect,
      workspaceId: true,
      attendanceVersion: true,
    },
  });
  if (!lesson || lesson.version !== Number(payload.lessonVersion)) return null;
  const now = await dbNow(tx);
  // Recheck lúc phát: buổi đổi/hủy, đã điểm danh hoặc workspace vừa bị khóa → bỏ.
  if (
    AFTER_START.has(group)
      ? !stillDue(group, { ...lesson, hasLink: false })
      : lesson.status !== "SCHEDULED" || lesson.startsAt <= now
  )
    return null;
  if (!(await workspaceActive(tx, workspaceId))) return null;
  const wanted = new Set(strings(payload.userIds));
  const people = (await recipients(tx, group, lesson)).filter((row) =>
    wanted.has(row.userId),
  );
  const klass = await tx.classroom.findFirst({
    where: { workspaceId, id: lesson.classId },
    select: { name: true },
  });
  return { group, lesson, people, className: klass?.name ?? "" };
}

export async function reminderNotifications(event: OutboxLike) {
  const workspaceId = str(payloadOf(event).workspaceId);
  return system(workspaceId, `outbox:${event.id}`, async (tx) => {
    const context = await reminderContext(tx, event);
    if (!context) return 0;
    const { group, lesson } = context;
    if (
      (group === "teacher_link_missing" ||
        group === "teacher_location_missing") &&
      !stillDue(group, {
        ...lesson,
        hasLink:
          (await tx.lesson.count({
            where: {
              workspaceId,
              id: lesson.id,
              meetingUrlCipher: { not: null },
            },
          })) > 0,
      })
    )
      return 0;
    return notify(tx, {
      eventId: event.id,
      workspaceId,
      category: AFTER_START.has(group) ? "ATTENDANCE" : "SCHEDULE",
      kind: NOTIFY_KIND[group],
      // Nhắc điểm danh mở thẳng màn điểm danh của buổi.
      targetType: AFTER_START.has(group) ? "LessonAttendance" : "Lesson",
      targetId: lesson.id,
      userIds: context.people.map((row) => row.userId),
      params: {
        classId: lesson.classId,
        startsAt: lesson.startsAt.toISOString(),
      },
    });
  });
}

/** Chỉ nhắc 24 giờ của học viên có email. */
export async function reminderEmails(event: OutboxLike): Promise<M03Email[]> {
  const payload = payloadOf(event);
  if (str(payload.group) !== "student_24h") return [];
  return system(str(payload.workspaceId), `outbox:${event.id}`, async (tx) => {
    const context = await reminderContext(tx, event);
    if (!context) return [];
    const { lesson, className } = context;
    const title = lesson.title ? ` — ${lesson.title}` : "";
    const message = {
      subject: `QLLH · Nhắc lịch học / 上课提醒 · ${className}`,
      text: [
        `Bạn có buổi học lớp ${className} sắp tới. / 您有一节课即将开始。`,
        `${lesson.code}${title}`,
        lessonWhen(lesson),
        lessonPlace(lesson),
        `Xem lịch / 查看课表: ${appUrl()}/hocvien/lich-hoc`,
      ].join("\n\n"),
    };
    return context.people.map((row) => ({ to: row.email, ...message }));
  });
}
