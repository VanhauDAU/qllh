import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  addLocalDays,
  instantToLocal,
  type RecurrenceRule,
} from "@qllh/domain";
import {
  cancelLesson,
  completeClass,
  completeLesson,
  completionPreview,
  createHoliday,
  createLesson,
  createSchedule,
  createScheduleFromPlan,
  createSystemHoliday,
  extendOpenRecurrences,
  deleteDraftLesson,
  deleteDraftLessons,
  deleteSystemHoliday,
  getLesson,
  joinLesson,
  lessonLobby,
  listClassLessons,
  listLessons,
  memberCalendar,
  memberCalendarIcs,
  memberClassLessons,
  memberLessonKeys,
  previewSchedule,
  provisionTeacher,
  publishLesson,
  publishLessons,
  registerLessonHook,
  reopenLesson,
  restoreLesson,
  saveLessonNote,
  setLessonScheduleVisibility,
  updateLesson,
  type LessonChange,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import {
  m03Class,
  m03Lesson,
  m03Membership,
  m03Student,
} from "../support/m03-fixtures";

/*
 * Lịch học M03 (M03-03/04): xem trước/tạo lịch lặp, DST, ngày nghỉ, công bố
 * chống trùng (kể cả chạy đua), sửa theo phạm vi, hủy/bù/khôi phục, hoàn
 * thành, lịch và vào lớp của học viên, `.ics`, hiệu ứng kết thúc lớp.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;
const MEETING = "https://meet.example.invalid/m03-schedule-room";
const DAY = 86_400_000;

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
let adminId: string;
const teacher = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const student = (user: { id: string; email: string }) => ({
  id: user.id,
  role: "STUDENT" as const,
  email: user.email,
  requestId: ids.requestId,
});
const systemHolidayIds: string[] = [];

/** Ngày địa phương (Asia/Ho_Chi_Minh) sau `days` ngày kể từ hôm nay. */
const localIn = (days: number, tz = "Asia/Ho_Chi_Minh") =>
  instantToLocal(new Date(Date.now() + days * DAY), tz).date;

function weeklyRule(
  weekday: number,
  startLocal: string,
  count: number,
  extra: Partial<RecurrenceRule> = {},
): RecurrenceRule {
  return {
    schemaVersion: 1,
    intervalWeeks: 1,
    slots: [{ weekday, startLocal, durationMin: 90 }],
    end: { count },
    skipHolidays: true,
    exclusions: [],
    dstChoices: {},
    ...extra,
  };
}

async function provision(name: string) {
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M03S ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

async function previewAndCreate(
  t: Teacher,
  classId: string,
  input: { localStartDate: string; rule: RecurrenceRule; timezone?: string },
  options: { publish?: boolean; pastReason?: string } = {},
) {
  const preview = await previewSchedule(teacher(t), classId, input);
  return {
    preview,
    created: await createSchedule(teacher(t), classId, {
      ...input,
      previewHash: preview.hash,
      ...options,
    }),
  };
}

beforeAll(async () => {
  adminId = await fixtureAdmin(suffix);
  a = await provision("m03sa");
  b = await provision("m03sb");
});

afterAll(async () => {
  if (systemHolidayIds.length)
    await owner.holiday.deleteMany({ where: { id: { in: systemHolidayIds } } });
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("recurrence preview and create (SCHEDULE-001–023)", () => {
  it("expands weekly lessons, skips holidays without reducing count and creates drafts", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    const start = localIn(40);
    const weekday = new Date(`${start}T00:00:00Z`).getUTCDay();
    const holiday = addLocalDays(start, 7);
    await createHoliday(teacher(a), { date: holiday, name: "Nghỉ" });
    await expect(
      createHoliday(teacher(a), { date: holiday, name: "Trùng" }),
    ).rejects.toMatchObject({ code: "HOLIDAY_EXISTS" });

    const input = {
      localStartDate: start,
      rule: weeklyRule(weekday, "19:00", 4),
    };
    const { preview, created } = await previewAndCreate(a, klass.id, input);
    expect(preview.rows.map((row) => row.flags)).toEqual([
      [],
      ["HOLIDAY_SKIPPED"],
      [],
      [],
      [],
    ]);
    expect(preview.lessonCount).toBe(4);
    expect(created).toMatchObject({ created: 4, drafts: 4, published: 0 });

    const list = await listClassLessons(teacher(a), klass.id);
    expect(list.lessons.map((lesson) => lesson.code)).toEqual([
      "B001",
      "B002",
      "B003",
      "B004",
    ]);
    // Buổi kế thừa link của lớp; giáo viên thấy link đầy đủ (Q13).
    expect(list.lessons[0]!.meetingUrl).toBe(MEETING);
    expect(list.stats).toMatchObject({ drafts: 4, scheduled: 0 });
    // Ngày nghỉ trong khoảng các buổi được trả kèm để đánh dấu (Q08).
    expect(list.holidays).toContainEqual(
      expect.objectContaining({
        date: holiday,
        name: "Nghỉ",
        scope: "WORKSPACE",
      }),
    );
    const week = await listLessons(teacher(a), {
      from: `${holiday}T00:00:00.000Z`,
      to: `${addLocalDays(holiday, 1)}T00:00:00.000Z`,
    });
    expect(week.holidays.map((row) => row.date)).toContain(holiday);
    // Revision không bao giờ chứa link (SCHEDULE-056).
    const revisions = await owner.lessonRevision.findMany({
      where: { lessonId: list.lessons[0]!.id },
    });
    expect(JSON.stringify(revisions)).not.toContain("meet.example");

    // Dữ liệu đổi sau lần xem trước (đã có nháp trùng giờ) → PREVIEW_STALE.
    await expect(
      createSchedule(teacher(a), klass.id, {
        ...input,
        previewHash: preview.hash,
      }),
    ).rejects.toMatchObject({ code: "PREVIEW_STALE" });
  });

  it("requires a DST choice for missing local times (SQ-M03-02)", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      timezone: "America/New_York",
    });
    // 14/03/2027: New York nhảy 02:00 → 03:00. Chủ nhật 02:30 không tồn tại.
    const input = {
      localStartDate: "2027-03-07",
      rule: weeklyRule(0, "02:30", 3),
    };
    const preview = await previewSchedule(teacher(a), klass.id, input);
    expect(preview.blocking.dstRequired).toBe(1);
    expect(preview.rows[1]).toMatchObject({
      localDate: "2027-03-14",
      dst: "GAP",
      flags: ["DST_CHOICE_REQUIRED"],
    });
    await expect(
      createSchedule(teacher(a), klass.id, {
        ...input,
        previewHash: preview.hash,
      }),
    ).rejects.toMatchObject({ code: "DST_CHOICE_REQUIRED" });

    const chosen = {
      ...input,
      rule: weeklyRule(0, "02:30", 3, {
        dstChoices: { "2027-03-14 02:30": "SHIFT_FORWARD" },
      }),
    };
    const { created } = await previewAndCreate(a, klass.id, chosen);
    expect(created.created).toBe(3);
    const lessons = await owner.lesson.findMany({
      where: { classId: klass.id },
      orderBy: { startsAt: "asc" },
    });
    // Tuần sau vẫn là 02:30 giờ địa phương (không cộng 168 giờ).
    expect(
      lessons.map(
        (row) => instantToLocal(row.startsAt, "America/New_York").time,
      ),
    ).toEqual(["02:30", "03:30", "02:30"]);
  });
});

describe("publish and overlap (M03-D04, SQ-M03-01)", () => {
  it("publishes drafts, rejects overlaps with details and lets exactly one racing publish win", async () => {
    const one = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const two = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const date = localIn(60);
    const make = (classId: string) =>
      createLesson(teacher(a), classId, {
        kind: "EXTRA",
        localDate: date,
        startLocal: "08:00",
        durationMin: 60,
      });
    const first = await make(one.id);
    const second = await make(two.id);
    const results = await Promise.allSettled([
      publishLesson(teacher(a), first.id, { expectedVersion: 0 }),
      publishLesson(teacher(a), second.id, { expectedVersion: 0 }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as
      PromiseRejectedResult | undefined;
    expect(rejected?.reason).toMatchObject({ code: "LESSON_OVERLAP" });

    // Lô công bố có buổi trùng: không ghi gì, kèm chi tiết buổi trùng.
    const third = await createLesson(teacher(a), one.id, {
      kind: "EXTRA",
      localDate: date,
      startLocal: "08:30",
      durationMin: 30,
    });
    const free = await createLesson(teacher(a), one.id, {
      kind: "EXTRA",
      localDate: date,
      startLocal: "10:00",
      durationMin: 30,
    });
    const error = await publishLessons(teacher(a), {
      lessons: [
        { id: free.id, expectedVersion: 0 },
        { id: third.id, expectedVersion: 0 },
      ],
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: "LESSON_OVERLAP" });
    expect(
      (error as { details: { conflicts: unknown[] } }).details.conflicts,
    ).toHaveLength(1);
    expect(
      (await owner.lesson.findUniqueOrThrow({ where: { id: free.id } })).status,
    ).toBe("DRAFT");
  });

  it("publishes a large batch with one grouped event and a short dedupe key", async () => {
    // Hồi quy: khóa dedupe từng nối ID mọi buổi, vượt VarChar(191) từ 4 buổi.
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const { created } = await previewAndCreate(a, klass.id, {
      localStartDate: localIn(400),
      rule: weeklyRule(2, "19:00", 24, { skipHolidays: false }),
    });
    expect(created.created).toBe(24);
    const drafts = (await listClassLessons(teacher(a), klass.id)).lessons;
    expect(drafts).toHaveLength(24);

    const published = await publishLessons(teacher(a), {
      lessons: drafts.map((row) => ({
        id: row.id,
        expectedVersion: row.version,
      })),
    });
    expect(published).toHaveLength(24);
    expect(
      await owner.lesson.count({
        where: { classId: klass.id, status: "SCHEDULED" },
      }),
    ).toBe(24);
    const events = await owner.outboxEvent.findMany({
      where: {
        type: "m03.lesson.published",
        dedupeKey: { contains: klass.id },
      },
    });
    expect(events).toHaveLength(1);
    expect(events[0]!.dedupeKey.length).toBeLessThanOrEqual(191);
    expect(
      (events[0]!.payload as { lessonIds: string[] }).lessonIds,
    ).toHaveLength(24);
  });
});

describe("edit, cancel, makeup, restore, complete (SCHEDULE-027–037)", () => {
  it("reschedules, enforces reasons, runs lesson hooks and keeps IDs/codes", async () => {
    const seen: LessonChange[] = [];
    registerLessonHook({
      key: `test.schedule.${suffix}`,
      async onChange(_ctx, change) {
        seen.push(change);
      },
    });
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const date = localIn(80);
    const lesson = await createLesson(teacher(a), klass.id, {
      kind: "REGULAR",
      localDate: date,
      startLocal: "14:00",
      durationMin: 60,
      publish: true,
    });
    expect(lesson.version).toBe(1);

    const moved = await updateLesson(teacher(a), lesson.id, {
      expectedVersion: 1,
      startLocal: "15:00",
    });
    if (moved.dryRun) throw new Error("unexpected dry run");
    expect(moved.lessons[0]).toMatchObject({
      id: lesson.id,
      code: lesson.code,
      version: 2,
    });
    expect(seen.at(-1)).toEqual({
      kind: "rescheduled",
      lessonIds: [lesson.id],
    });

    // Version cũ → không ghi đè.
    await expect(
      updateLesson(teacher(a), lesson.id, {
        expectedVersion: 1,
        startLocal: "16:00",
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });

    await expect(
      cancelLesson(teacher(a), lesson.id, { expectedVersion: 2, reason: " " }),
    ).rejects.toThrow();
    const cancelled = await cancelLesson(teacher(a), lesson.id, {
      expectedVersion: 2,
      reason: "Giáo viên ốm",
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(seen.at(-1)).toEqual({ kind: "cancelled", lessonIds: [lesson.id] });

    // Buổi bù → khôi phục bị chặn; bù thứ hai bị chặn.
    const makeup = await createLesson(teacher(a), klass.id, {
      kind: "MAKEUP",
      makeupForId: lesson.id,
      localDate: addLocalDays(date, 1),
      startLocal: "15:00",
      durationMin: 60,
      publish: true,
    });
    await expect(
      createLesson(teacher(a), klass.id, {
        kind: "MAKEUP",
        makeupForId: lesson.id,
        localDate: addLocalDays(date, 2),
        startLocal: "15:00",
        durationMin: 60,
      }),
    ).rejects.toMatchObject({ code: "MAKEUP_EXISTS" });
    await expect(
      restoreLesson(teacher(a), lesson.id, { expectedVersion: 3 }),
    ).rejects.toMatchObject({ code: "MAKEUP_EXISTS" });
    await cancelLesson(teacher(a), makeup.id, {
      expectedVersion: makeup.version,
      reason: "Không cần bù",
    });
    const restored = await restoreLesson(teacher(a), lesson.id, {
      expectedVersion: 3,
    });
    expect(restored).toMatchObject({ status: "SCHEDULED", cancelReason: null });
    expect(seen.at(-1)).toEqual({ kind: "restored", lessonIds: [lesson.id] });

    // Hoàn thành sớm cần lý do; mở lại cần lý do.
    await expect(
      completeLesson(teacher(a), lesson.id, { expectedVersion: 4 }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    const done = await completeLesson(teacher(a), lesson.id, {
      expectedVersion: 4,
      reason: "Dạy bù sớm",
    });
    expect(done.status).toBe("COMPLETED");
    const reopened = await reopenLesson(teacher(a), lesson.id, {
      expectedVersion: 5,
      reason: "Đánh dấu nhầm",
    });
    expect(reopened.status).toBe("SCHEDULED");

    const detail = await getLesson(teacher(a), lesson.id);
    expect(detail.revisions.map((row) => row.kind)).toEqual([
      "REOPENED",
      "COMPLETED",
      "RESTORED",
      "CANCELLED",
      "RESCHEDULED",
      "PUBLISHED",
      "CREATED",
    ]);

    const note = await saveLessonNote(teacher(a), lesson.id, {
      body: "Nhớ mang loa",
      expectedVersion: null,
    });
    expect(note.version).toBe(0);
    await expect(
      saveLessonNote(teacher(a), lesson.id, {
        body: "x",
        expectedVersion: null,
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
  });

  it("requires a reason when rescheduling close to start", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const soon = new Date(Date.now() + 60 * 60_000);
    const local = instantToLocal(soon, "Asia/Ho_Chi_Minh");
    const lesson = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: local.date,
      startLocal: local.time,
      durationMin: 30,
      publish: true,
    });
    await expect(
      updateLesson(teacher(a), lesson.id, {
        expectedVersion: 1,
        durationMin: 45,
      }),
    ).rejects.toMatchObject({ code: "SHORT_NOTICE_REASON_REQUIRED" });
    const ok = await updateLesson(teacher(a), lesson.id, {
      expectedVersion: 1,
      durationMin: 45,
      reason: "Kéo dài ôn tập",
    });
    expect(ok.dryRun).toBe(false);
  });

  it("changes the meeting link or mode of one lesson without touching the class", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    const lesson = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: localIn(40),
      startLocal: "19:00",
      durationMin: 60,
      publish: true,
    });
    expect(lesson.meetingUrl).toBe(MEETING);
    const other = `${MEETING}-moi`;
    const relinked = await updateLesson(teacher(a), lesson.id, {
      expectedVersion: lesson.version,
      meetingUrl: other,
    });
    expect(relinked.dryRun).toBe(false);
    const after = (await getLesson(teacher(a), lesson.id)).lesson;
    expect(after).toMatchObject({
      mode: "ONLINE",
      meetingUrl: other,
      modeOverridden: true,
    });
    // Đổi sang trực tiếp: bỏ link, lưu địa điểm.
    await updateLesson(teacher(a), lesson.id, {
      expectedVersion: after.version,
      mode: "IN_PERSON",
      location: "Phòng 201",
    });
    expect((await getLesson(teacher(a), lesson.id)).lesson).toMatchObject({
      mode: "IN_PERSON",
      location: "Phòng 201",
      meetingUrl: null,
    });
    const classroom = await owner.classroom.findUniqueOrThrow({
      where: { id: klass.id },
    });
    expect(classroom.mode).toBe("ONLINE");
  });

  it("edits all future lessons of a series, skips exceptions and splits the recurrence", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const start = localIn(100);
    const weekday = new Date(`${start}T00:00:00Z`).getUTCDay();
    await previewAndCreate(
      a,
      klass.id,
      {
        localStartDate: start,
        rule: weeklyRule(weekday, "07:00", 4),
      },
      { publish: true },
    );
    const lessons = (await listClassLessons(teacher(a), klass.id)).lessons;
    expect(lessons.every((row) => row.status === "SCHEDULED")).toBe(true);

    // Buổi 3 sửa riêng → thành ngoại lệ của chuỗi.
    await updateLesson(teacher(a), lessons[2]!.id, {
      expectedVersion: lessons[2]!.version,
      title: "Ôn thi",
    });
    const preview = await updateLesson(teacher(a), lessons[0]!.id, {
      expectedVersion: lessons[0]!.version,
      scope: "ALL_FUTURE",
      startLocal: "06:00",
      dryRun: true,
    });
    if (!preview.dryRun) throw new Error("expected dry run");
    expect(preview.lessons).toHaveLength(3);
    expect(preview.skippedExceptions).toBe(1);

    await updateLesson(teacher(a), lessons[0]!.id, {
      expectedVersion: lessons[0]!.version,
      scope: "ALL_FUTURE",
      startLocal: "06:00",
    });
    const after = (await listClassLessons(teacher(a), klass.id)).lessons;
    expect(after.map((row) => row.localOrigin.startLocal)).toEqual([
      "06:00",
      "06:00",
      "07:00",
      "06:00",
    ]);
    expect(after.map((row) => row.id)).toEqual(lessons.map((row) => row.id));
    const recurrences = await owner.recurrence.findMany({
      where: { classId: klass.id },
      orderBy: { createdAt: "asc" },
    });
    expect(recurrences.map((row) => row.status)).toEqual(["ENDED", "ACTIVE"]);
    expect(recurrences[1]!.splitFromId).toBe(recurrences[0]!.id);
  });

  it("deletes drafts only and hides lessons of other workspaces", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const draft = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: localIn(120),
      startLocal: "09:00",
      durationMin: 60,
    });
    await expect(getLesson(teacher(b), draft.id)).rejects.toMatchObject({
      code: "LESSON_NOT_FOUND",
    });
    await expect(
      deleteDraftLesson(teacher(b), draft.id, { expectedVersion: 0 }),
    ).rejects.toMatchObject({ code: "LESSON_NOT_FOUND" });
    await deleteDraftLesson(teacher(a), draft.id, { expectedVersion: 0 });
    expect(await owner.lesson.count({ where: { id: draft.id } })).toBe(0);
    // Mã không tái dùng (M03-D13).
    const next = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: localIn(121),
      startLocal: "09:00",
      durationMin: 60,
    });
    expect(next.code).toBe("B002");
  });

  it("deletes many drafts at once, all-or-nothing on stale or published rows", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    // Giáo viên nhập lại lịch của những tuần đã dạy: hàng loạt nháp cần dọn.
    const { created } = await previewAndCreate(a, klass.id, {
      localStartDate: localIn(500),
      rule: weeklyRule(3, "18:00", 6, { skipHolidays: false }),
    });
    expect(created.created).toBe(6);
    const drafts = (await listClassLessons(teacher(a), klass.id)).lessons;
    const [published, ...rest] = drafts;
    await publishLesson(teacher(a), published!.id, {
      expectedVersion: published!.version,
    });
    const items = rest.map((row) => ({
      id: row.id,
      expectedVersion: row.version,
    }));

    // Lẫn một buổi đã công bố → cả lô dừng, không xóa gì.
    await expect(
      deleteDraftLessons(teacher(a), {
        lessons: [
          ...items,
          { id: published!.id, expectedVersion: published!.version + 1 },
        ],
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    // Version cũ → cả lô dừng.
    await expect(
      deleteDraftLessons(teacher(a), {
        lessons: [{ ...items[0]!, expectedVersion: 99 }, ...items.slice(1)],
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    // Workspace khác không thấy buổi.
    await expect(
      deleteDraftLessons(teacher(b), { lessons: items }),
    ).rejects.toMatchObject({ code: "LESSON_NOT_FOUND" });
    expect(await owner.lesson.count({ where: { classId: klass.id } })).toBe(6);

    const result = await deleteDraftLessons(teacher(a), { lessons: items });
    expect(result.deleted).toHaveLength(5);
    expect(result.kept).toEqual([]);
    const left = await owner.lesson.findMany({ where: { classId: klass.id } });
    expect(left.map((row) => row.id)).toEqual([published!.id]);
    expect(
      await owner.auditEvent.count({
        where: {
          action: "m03.lesson.deleted",
          targetId: { in: items.map((item) => item.id) },
        },
      }),
    ).toBe(5);
  });
});

describe("student calendar, join and ics (M03-D08, M03-D10)", () => {
  it("hides and shows a cancelled lesson without removing its records", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const learner = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "hidden-schedule",
      code: `HV${suffix}H`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: learner.student.id,
      joinedAt: new Date(Date.now() - DAY),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + DAY),
    });
    const actor = teacher(a);
    const calendarQuery = {
      from: new Date().toISOString(),
      to: new Date(Date.now() + 2 * DAY).toISOString(),
    };
    const learnerActor = student(learner.user);
    const containsLesson = (rows: readonly { id: string }[]) =>
      rows.some((row) => row.id === lesson.id);
    await expect(
      setLessonScheduleVisibility(actor, lesson.id, {
        expectedVersion: lesson.version,
        hidden: true,
      }),
    ).rejects.toMatchObject({ code: "LESSON_STATE_INVALID" });
    await saveLessonNote(actor, lesson.id, {
      body: "Ghi chú vẫn có trong hồ sơ",
      expectedVersion: null,
    });
    const cancelled = await cancelLesson(actor, lesson.id, {
      expectedVersion: lesson.version,
      reason: "Dời buổi học",
    });
    const hide = { expectedVersion: cancelled.version, hidden: true };
    await expect(
      setLessonScheduleVisibility(teacher(b), lesson.id, hide),
    ).rejects.toMatchObject({ code: "LESSON_NOT_FOUND" });
    const hidden = await setLessonScheduleVisibility(actor, lesson.id, hide);
    await expect(
      setLessonScheduleVisibility(actor, lesson.id, {
        expectedVersion: cancelled.version,
        hidden: false,
      }),
    ).rejects.toMatchObject({
      code: "LESSON_STATE_INVALID",
      details: { reason: "STALE_VERSION" },
    });

    expect(
      containsLesson((await listLessons(actor, calendarQuery)).lessons),
    ).toBe(false);
    expect((await listClassLessons(actor, klass.id)).lessons).toContainEqual(
      expect.objectContaining({ id: lesson.id, hiddenFromSchedule: true }),
    );
    expect(
      containsLesson(
        (await memberCalendar(learnerActor, calendarQuery)).lessons,
      ),
    ).toBe(false);
    expect(
      containsLesson(
        (await memberClassLessons(learnerActor, membership.id)).lessons,
      ),
    ).toBe(false);
    const calendarFile = () =>
      memberCalendarIcs(learnerActor, {
        calendarName: "Lịch học",
        baseUrl: "http://localhost:3000",
      });
    expect(await calendarFile()).not.toContain(`UID:${lesson.id}@qllh`);
    expect(await lessonLobby(learnerActor, lesson.id)).toMatchObject({
      outcome: "LESSON_INACTIVE",
      lesson: { id: lesson.id, status: "CANCELLED" },
    });
    expect(await getLesson(actor, lesson.id)).toMatchObject({
      lesson: { status: "CANCELLED", cancelReason: "Dời buổi học" },
      note: { body: "Ghi chú vẫn có trong hồ sơ" },
      revisions: expect.arrayContaining([
        expect.objectContaining({ kind: "CANCELLED" }),
      ]),
    });

    const shown = await setLessonScheduleVisibility(actor, lesson.id, {
      expectedVersion: hidden.version,
      hidden: false,
    });
    expect(shown).toMatchObject({
      status: "CANCELLED",
      hiddenFromSchedule: false,
    });
    expect(
      containsLesson((await listLessons(actor, calendarQuery)).lessons),
    ).toBe(true);
    expect(
      containsLesson(
        (await memberCalendar(learnerActor, calendarQuery)).lessons,
      ),
    ).toBe(true);
    expect(await calendarFile()).toContain(`UID:${lesson.id}@qllh`);

    const hiddenAgain = await setLessonScheduleVisibility(actor, lesson.id, {
      expectedVersion: shown.version,
      hidden: true,
    });
    expect(
      await restoreLesson(actor, lesson.id, {
        expectedVersion: hiddenAgain.version,
      }),
    ).toMatchObject({ status: "SCHEDULED", hiddenFromSchedule: false });
  });

  it("shows only published lessons with a whitelisted DTO and gates joining", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
      meetingUrl: MEETING,
    });
    const me = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "sched-me",
      code: `HV${tag()}`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: me.student.id,
      joinedAt: new Date(Date.now() - 10 * DAY),
    });
    const now = new Date(Date.now() + 5 * 60_000);
    const soon = instantToLocal(now, "Asia/Ho_Chi_Minh");
    const live = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: soon.date,
      startLocal: soon.time,
      durationMin: 30,
      publish: true,
    });
    const later = await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: localIn(3),
      startLocal: "20:00",
      durationMin: 30,
      publish: true,
    });
    await createLesson(teacher(a), klass.id, {
      kind: "EXTRA",
      localDate: localIn(4),
      startLocal: "20:00",
      durationMin: 30,
    });

    const calendar = await memberCalendar(student(me.user), {
      from: new Date(Date.now() - DAY).toISOString(),
      to: new Date(Date.now() + 30 * DAY).toISOString(),
    });
    expect(calendar.lessons.map((row) => row.id)).toEqual([live.id, later.id]);
    expect(Object.keys(calendar.lessons[0]!).sort()).toEqual(
      [...memberLessonKeys].sort(),
    );
    expect(JSON.stringify(calendar)).not.toContain("meet.example");

    const allowed = await joinLesson(student(me.user), live.id);
    expect(allowed).toEqual({ outcome: "ALLOWED", url: MEETING });
    const notOpen = await joinLesson(student(me.user), later.id);
    expect(notOpen).toEqual({ outcome: "NOT_OPEN", url: null });
    const events = await owner.lessonJoinEvent.findMany({
      where: { membershipId: membership.id },
      orderBy: { clickedAt: "asc" },
    });
    expect(events.map((row) => row.outcome)).toEqual([
      "REDIRECTED",
      "DENIED_WINDOW",
    ]);
    // Vào lớp không tạo điểm danh.
    expect(
      await owner.attendance.count({ where: { workspaceId: a.workspaceId } }),
    ).toBe(0);

    const ics = await memberCalendarIcs(student(me.user), {
      baseUrl: "https://qllh.example.invalid",
      calendarName: "Lịch học",
    });
    expect(ics).toContain(`UID:${live.id}@qllh`);
    expect(ics).not.toContain("meet.example");
    expect(
      ics.split("\r\n").every((line) => Buffer.byteLength(line) <= 75),
    ).toBe(true);
  });
});

describe("planned schedule, holidays and class completion (Q10, Q08, M03-D12)", () => {
  it("creates drafts from the planned schedule and cancels future lessons on completion", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const start = localIn(30);
    await owner.classroom.update({
      where: { id: klass.id },
      data: {
        plannedWeekdays: [1, 3],
        plannedStartTime: "18:00",
        plannedEndTime: "19:30",
        plannedSessions: 6,
        expectedStart: new Date(`${start}T00:00:00Z`),
      },
    });
    const result = await createScheduleFromPlan(teacher(a), klass.id);
    expect(result).toMatchObject({ status: "CREATED", created: 6, drafts: 6 });
    expect(await createScheduleFromPlan(teacher(a), klass.id)).toEqual({
      status: "NEEDS_REVIEW",
      reason: "HAS_LESSONS",
    });

    const lessons = (await listClassLessons(teacher(a), klass.id)).lessons;
    await publishLessons(teacher(a), {
      lessons: lessons.slice(0, 3).map((row) => ({
        id: row.id,
        expectedVersion: row.version,
      })),
    });
    // Lớp fixture tạo thẳng bằng owner: bù bộ đếm lớp để M02 trừ khi hoàn thành.
    await owner.workspaceUsage.update({
      where: { workspaceId: a.workspaceId },
      data: { classCount: { increment: 1 } },
    });
    const fresh = await owner.classroom.findUniqueOrThrow({
      where: { id: klass.id },
    });
    // Mục 8.13: preview báo trước số buổi bị hủy/xóa, không chặn.
    const preview = await completionPreview(teacher(a), klass.id);
    expect(preview.effects).toContain("m03.schedule");
    expect(preview.warnings).toMatchObject({
      lessonsToCancel: 3,
      draftsToRemove: 3,
      lessonsWithoutAttendance: 0,
      lessonsNotCompleted: 0,
    });
    await completeClass(teacher(a), klass.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: fresh.version,
    });
    const after = await owner.lesson.findMany({ where: { classId: klass.id } });
    expect(after).toHaveLength(3);
    expect(after.every((row) => row.status === "CANCELLED")).toBe(true);
    expect(after.every((row) => row.cancelReason === "CLASS_COMPLETED")).toBe(
      true,
    );
    expect(
      (await owner.recurrence.findMany({ where: { classId: klass.id } })).every(
        (row) => row.status === "ENDED",
      ),
    ).toBe(true);
  });

  it("keeps a continuous class 8 weeks ahead and extends it daily (M02 Q16)", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const start = localIn(2);
    await owner.classroom.update({
      where: { id: klass.id },
      data: {
        plannedWeekdays: [1, 4],
        plannedStartTime: "18:00",
        plannedEndTime: "19:30",
        // Thứ năm học giờ riêng.
        plannedDayTimes: { "4": "19:00" },
        plannedSessions: null,
        expectedStart: new Date(`${start}T00:00:00Z`),
      },
    });
    const result = await createScheduleFromPlan(teacher(a), klass.id);
    expect(result).toMatchObject({ status: "CREATED" });
    const recurrence = await owner.recurrence.findFirstOrThrow({
      where: { classId: klass.id },
    });
    expect(recurrence.rule).toMatchObject({ end: { open: true } });
    const first = await owner.lesson.findMany({
      where: { classId: klass.id },
      orderBy: { startsAt: "asc" },
    });
    // 8 tuần × 2 buổi (±1 tùy ngày bắt đầu rơi vào thứ nào).
    expect(first.length).toBeGreaterThanOrEqual(15);
    expect(first.length).toBeLessThanOrEqual(17);
    const horizon = addLocalDays(start, 8 * 7);
    const local = (row: { startsAt: Date }) =>
      instantToLocal(row.startsAt, "Asia/Ho_Chi_Minh");
    expect(first.every((row) => local(row).date <= horizon)).toBe(true);
    const thursday = first.find(
      (row) => new Date(`${local(row).date}T00:00:00Z`).getUTCDay() === 4,
    );
    expect(local(thursday!).time).toBe("19:00");

    // Chạy lại cùng ngày: không sinh thêm.
    expect(
      await owner.$transaction((tx) =>
        extendOpenRecurrences(tx, {
          workspaceId: a.workspaceId,
          now: new Date(),
        }),
      ),
    ).toBe(0);
    // Hai tuần sau: thêm khoảng 4 buổi mới, không trùng buổi cũ.
    const later = new Date(Date.now() + 14 * DAY);
    const added = await owner.$transaction((tx) =>
      extendOpenRecurrences(tx, { workspaceId: a.workspaceId, now: later }),
    );
    expect(added).toBeGreaterThanOrEqual(3);
    expect(added).toBeLessThanOrEqual(5);
    const after = await owner.lesson.findMany({ where: { classId: klass.id } });
    expect(after).toHaveLength(first.length + added);
    expect(new Set(after.map((row) => row.startsAt.getTime())).size).toBe(
      after.length,
    );
    // Buổi gần nhất còn nháp nên buổi mới cũng là nháp.
    expect(after.every((row) => row.status === "DRAFT")).toBe(true);

    // Chuỗi đã kết thúc thì không sinh thêm.
    await owner.recurrence.update({
      where: { id: recurrence.id },
      data: { status: "ENDED" },
    });
    expect(
      await owner.$transaction((tx) =>
        extendOpenRecurrences(tx, {
          workspaceId: a.workspaceId,
          now: new Date(Date.now() + 28 * DAY),
        }),
      ),
    ).toBe(0);
  });

  /** Lớp học liên tục từ lịch dự kiến: một buổi mỗi tuần vào `weekday`/`time`. */
  async function continuousClass(weekday: number, start: string, end: string) {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    await owner.classroom.update({
      where: { id: klass.id },
      data: {
        plannedWeekdays: [weekday],
        plannedStartTime: start,
        plannedEndTime: end,
        plannedDayTimes: {},
        plannedSessions: null,
        expectedStart: new Date(`${localIn(2)}T00:00:00Z`),
      },
    });
    expect(await createScheduleFromPlan(teacher(a), klass.id)).toMatchObject({
      status: "CREATED",
    });
    return klass;
  }

  it("extends every open series, not only the first page (SCH-003)", async () => {
    const classes = [
      await continuousClass(0, "05:05", "05:35"),
      await continuousClass(0, "06:05", "06:35"),
      await continuousClass(0, "07:05", "07:35"),
    ];
    const before = await Promise.all(
      classes.map((klass) =>
        owner.lesson.count({ where: { classId: klass.id } }),
      ),
    );
    await owner.$transaction(
      (tx) =>
        extendOpenRecurrences(tx, {
          workspaceId: a.workspaceId,
          now: new Date(Date.now() + 21 * DAY),
          pageSize: 1,
        }),
      { timeout: 60_000 },
    );
    for (const [index, klass] of classes.entries())
      expect(
        await owner.lesson.count({ where: { classId: klass.id } }),
      ).toBeGreaterThan(before[index]!);
  });

  it("does not regenerate or skip dates after the latest lesson is moved", async () => {
    const extend = (days: number) =>
      owner.$transaction(
        (tx) =>
          extendOpenRecurrences(tx, {
            workspaceId: a.workspaceId,
            now: new Date(Date.now() + days * DAY),
          }),
        { timeout: 60_000 },
      );
    const localDates = async (classId: string) =>
      (
        await owner.lesson.findMany({
          where: { classId },
          orderBy: { startsAt: "asc" },
        })
      ).map((row) => (row.localOrigin as { localDate: string }).localDate);

    // Dời buổi cuối sớm hơn một ngày: ngày gốc không được sinh lại.
    const earlier = await continuousClass(2, "05:10", "05:40");
    const lastEarly = await owner.lesson.findFirstOrThrow({
      where: { classId: earlier.id },
      orderBy: { startsAt: "desc" },
    });
    const earlyOrigin = (lastEarly.localOrigin as { localDate: string })
      .localDate;
    const moved = await updateLesson(teacher(a), lastEarly.id, {
      expectedVersion: lastEarly.version,
      localDate: addLocalDays(earlyOrigin, -1),
    });
    if (moved.dryRun) throw new Error("unexpected dry run");
    await extend(14);
    const early = await localDates(earlier.id);
    expect(early).not.toContain(earlyOrigin);
    expect(new Set(early).size).toBe(early.length);

    // Dời buổi cuối muộn hơn qua tuần sau: tuần giữa không bị bỏ.
    const later = await continuousClass(3, "05:10", "05:40");
    const lastLate = await owner.lesson.findFirstOrThrow({
      where: { classId: later.id },
      orderBy: { startsAt: "desc" },
    });
    const lateOrigin = (lastLate.localOrigin as { localDate: string })
      .localDate;
    const pushed = await updateLesson(teacher(a), lastLate.id, {
      expectedVersion: lastLate.version,
      localDate: addLocalDays(lateOrigin, 9),
    });
    if (pushed.dryRun) throw new Error("unexpected dry run");
    await extend(14);
    expect(await localDates(later.id)).toContain(addLocalDays(lateOrigin, 7));
  });

  it("keeps publishing a published series after its latest lesson is cancelled (SCH-004)", async () => {
    const klass = await continuousClass(6, "05:05", "05:35");
    const lessons = await owner.lesson.findMany({
      where: { classId: klass.id },
      orderBy: { startsAt: "asc" },
    });
    // Chuỗi đã công bố, rồi buổi cuối bị hủy.
    await owner.lesson.updateMany({
      where: { classId: klass.id },
      data: { status: "SCHEDULED", publishedAt: new Date() },
    });
    await owner.lesson.update({
      where: { id: lessons.at(-1)!.id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
        cancelReason: "Nghỉ",
      },
    });
    await owner.$transaction(
      (tx) =>
        extendOpenRecurrences(tx, {
          workspaceId: a.workspaceId,
          now: new Date(Date.now() + 21 * DAY),
        }),
      { timeout: 60_000 },
    );
    const added = await owner.lesson.findMany({
      where: { classId: klass.id, id: { notIn: lessons.map((row) => row.id) } },
    });
    expect(added.length).toBeGreaterThan(0);
    expect(added.every((row) => row.status === "SCHEDULED")).toBe(true);
  });

  it("lets only admins manage system holidays and teachers see them", async () => {
    const admin = {
      id: adminId,
      role: "ADMIN" as const,
      requestId: ids.requestId,
    };
    const date = `2099-0${(seq % 9) + 1}-1${seq % 9}`;
    const holiday = await createSystemHoliday(admin, { date, name: "Tết" });
    systemHolidayIds.push(holiday.id);
    await expect(
      createSystemHoliday(teacher(a), { date, name: "x" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const lessons = await listLessons(teacher(a), {
      from: new Date().toISOString(),
      to: new Date(Date.now() + 10 * DAY).toISOString(),
    });
    expect(Array.isArray(lessons.lessons)).toBe(true);
    await deleteSystemHoliday(admin, holiday.id);
  });
});
