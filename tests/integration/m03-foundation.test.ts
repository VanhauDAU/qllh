import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, studentTransaction, type Prisma } from "@qllh/database";
import {
  decryptField,
  isLessonOverlapViolation,
  memberLessonJoin,
  memberLessons,
  memberTransaction,
  nextAbsenceCode,
  nextLessonCode,
  provisionTeacher,
  teacherTransaction,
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
import { ELIGIBILITY_CASES } from "../support/m03-eligibility-cases";

/*
 * Nền M03 (M03-00/01): exclusion chống trùng, mã buổi, RLS, hàm projection
 * học viên, ngữ cảnh MEMBER, sửa lịch sử membership. Dữ liệu tạm chứa
 * `suffix`, tự dọn.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let seq = 0;
const tag = () => `${suffix.slice(0, 4)}${String(seq++).padStart(3, "0")}`;
const phone = () =>
  `+848${String(Date.now()).slice(-6)}${String(seq++).padStart(2, "0")}`;
const MEETING = "https://meet.example.invalid/m03-room";

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
const teacherActor = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const studentActor = (user: { id: string; email: string }) => ({
  id: user.id,
  role: "STUDENT" as const,
  email: user.email,
  requestId: ids.requestId,
});

async function teacher(name: string) {
  const adminId = await fixtureAdmin(suffix);
  return provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${name}`,
      email: ids.email(name),
      phoneE164: phone(),
      workspaceName: `M03 ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

/** Ghi buổi SCHEDULED qua ngữ cảnh giáo viên (RLS thật), mã cấp như service. */
async function scheduleLesson(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    classId: string;
    startsAt: Date;
    minutes: number;
  },
  status: "SCHEDULED" | "DRAFT" = "SCHEDULED",
) {
  return tx.lesson.create({
    data: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      code: await nextLessonCode(tx, input.classId),
      startsAt: input.startsAt,
      endsAt: new Date(input.startsAt.getTime() + input.minutes * 60_000),
      timezone: "Asia/Ho_Chi_Minh",
      localOrigin: {
        localDate: "2030-01-01",
        startLocal: "19:00",
        endLocal: "20:30",
      },
      mode: "ONLINE",
      status,
      publishedAt: status === "DRAFT" ? null : input.startsAt,
      createdById: a.userId,
    },
  });
}

beforeAll(async () => {
  a = await teacher("m03a");
  b = await teacher("m03b");
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("lesson overlap exclusion (M03-D04, SQ-M03-01)", () => {
  it("blocks overlapping scheduled lessons but allows drafts and adjacent lessons", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const base = { workspaceId: a.workspaceId, classId: klass.id };
    const start = new Date("2030-03-04T12:00:00Z");
    await teacherTransaction(
      teacherActor(a),
      { write: true },
      async ({ tx }) => {
        await scheduleLesson(tx, { ...base, startsAt: start, minutes: 90 });
        // Tiếp giáp [12:00, 13:30) và [13:30, 14:00): không trùng.
        await scheduleLesson(tx, {
          ...base,
          startsAt: new Date(start.getTime() + 90 * 60_000),
          minutes: 30,
        });
        // Nháp được trùng (Q01).
        await scheduleLesson(
          tx,
          { ...base, startsAt: start, minutes: 60 },
          "DRAFT",
        );
      },
    );
    const error = await teacherTransaction(
      teacherActor(a),
      { write: true },
      ({ tx }) =>
        scheduleLesson(tx, {
          ...base,
          startsAt: new Date(start.getTime() + 30 * 60_000),
          minutes: 60,
        }),
    ).catch((err: unknown) => err);
    expect(isLessonOverlapViolation(error)).toBe(true);
  });

  it("lets exactly one of two racing publishes win", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const startsAt = new Date("2030-04-01T12:00:00Z");
    const results = await Promise.allSettled(
      [0, 1].map(() =>
        teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
          scheduleLesson(tx, {
            workspaceId: a.workspaceId,
            classId: klass.id,
            startsAt,
            minutes: 90,
          }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(isLessonOverlapViolation(rejected?.reason)).toBe(true);
  });

  it("does not block lessons of another workspace at the same time", async () => {
    const klass = await m03Class(owner, {
      workspaceId: b.workspaceId,
      teacherId: b.userId,
      tag: tag(),
    });
    await m03Lesson(owner, {
      workspaceId: b.workspaceId,
      classId: klass.id,
      teacherId: b.userId,
      startsAt: new Date("2030-04-01T12:00:00Z"),
    });
  });
});

describe("lesson codes (M03-D13)", () => {
  it("issues unique sequential codes per class under concurrency", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const codes = await Promise.all(
      Array.from({ length: 5 }, () =>
        teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
          nextLessonCode(tx, klass.id),
        ),
      ),
    );
    expect([...codes].sort()).toEqual(["B001", "B002", "B003", "B004", "B005"]);
  });
});

describe("RLS and student projection (M03-D08)", () => {
  it("hides the Lesson table from students and other workspaces", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const { user, student } = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "rls",
      code: `HV${tag()}`,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: student.id,
      joinedAt: new Date("2030-01-01T00:00:00Z"),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date("2030-05-01T12:00:00Z"),
      status: "CANCELLED",
      meetingUrl: MEETING,
    });
    const direct = await studentTransaction(studentActor(user), (tx) =>
      tx.lesson.findMany({ where: { id: lesson.id } }),
    );
    expect(direct).toHaveLength(0);
    const otherTeacher = await teacherTransaction(
      teacherActor(b),
      { write: false },
      ({ tx }) => tx.lesson.findMany({ where: { id: lesson.id } }),
    );
    expect(otherTeacher).toHaveLength(0);
    const rows = await studentTransaction(studentActor(user), (tx) =>
      memberLessons(
        tx,
        new Date("2030-05-01T00:00:00Z"),
        new Date("2030-05-02T00:00:00Z"),
      ),
    );
    expect(rows.map((row) => row.id)).toEqual([lesson.id]);
    expect(rows[0]!.hasMeetingLink).toBe(true);
    expect(Object.keys(rows[0]!)).not.toContain("meetingUrlCipher");
  });

  it.each(ELIGIBILITY_CASES)(
    "matches the TypeScript eligibility table in SQL: $name",
    async (testCase) => {
      const klass = await m03Class(owner, {
        workspaceId: a.workspaceId,
        teacherId: a.userId,
        tag: tag(),
      });
      const name = `case${seq++}`;
      const { user, student } = await m03Student(owner, {
        workspaceId: a.workspaceId,
        suffix,
        name,
        code: `HV${tag()}`,
      });
      const live = testCase.changes.filter((change) => !change.voided);
      const current = live[live.length - 1]!.toStatus;
      const membership = await owner.membership.create({
        data: {
          workspaceId: a.workspaceId,
          classId: klass.id,
          studentId: student.id,
          status: current,
          joinedAt: new Date(testCase.changes[0]!.at),
        },
      });
      for (const change of testCase.changes)
        await owner.membershipChange.create({
          data: {
            workspaceId: a.workspaceId,
            membershipId: membership.id,
            toStatus: change.toStatus,
            source: "TEACHER_ADDED",
            effectiveAt: new Date(change.at),
            recordedAt: new Date(change.recordedAt ?? change.at),
            voidedAt: change.voided ? new Date(change.at) : null,
            voidReason: change.voided ? "Sửa sai" : null,
          },
        });
      const lessonIds = new Map<string, string>();
      for (const probe of testCase.probes) {
        const lesson = await m03Lesson(owner, {
          workspaceId: a.workspaceId,
          classId: klass.id,
          teacherId: a.userId,
          startsAt: new Date(probe.at),
          minutes: 15,
          status: "CANCELLED",
        });
        lessonIds.set(probe.at, lesson.id);
        const [row] = await owner.$queryRaw<Array<{ status: string | null }>>`
          SELECT m03_status_at(${membership.id}, ${new Date(probe.at)}::timestamptz)::text AS status`;
        expect(row!.status, probe.at).toBe(probe.status);
      }
      const visible = await studentTransaction(studentActor(user), (tx) =>
        memberLessons(
          tx,
          new Date("2026-11-01T00:00:00Z"),
          new Date("2027-06-01T00:00:00Z"),
        ),
      );
      const seen = new Set(visible.map((row) => row.id));
      for (const probe of testCase.probes)
        expect(seen.has(lessonIds.get(probe.at)!), `visible ${probe.at}`).toBe(
          probe.visible,
        );
    },
  );
});

describe("join check (mục 8.5, SQ-M03-03)", () => {
  it("returns the link only when every condition holds", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const active = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "join-active",
      code: `HV${tag()}`,
    });
    const paused = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "join-paused",
      code: `HV${tag()}`,
    });
    const outsider = await m03Student(owner, {
      workspaceId: b.workspaceId,
      suffix,
      name: "join-outsider",
      code: `HV${tag()}`,
    });
    const joinedAt = new Date(Date.now() - 30 * 86_400_000);
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: active.student.id,
      joinedAt,
    });
    await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: paused.student.id,
      joinedAt,
      history: [{ toStatus: "PAUSED", at: new Date(Date.now() - 86_400_000) }],
    });
    // Buổi tương lai xa để không đụng buổi của test khác trong workspace a.
    const soon = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * 60_000),
      meetingUrl: MEETING,
    });
    const later = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 3 * 3_600_000),
      meetingUrl: MEETING,
    });
    const draft = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date(Date.now() + 5 * 60_000),
      status: "DRAFT",
      meetingUrl: MEETING,
    });
    const join = (user: { id: string; email: string }, lessonId: string) =>
      studentTransaction(studentActor(user), (tx) =>
        memberLessonJoin(tx, lessonId),
      );
    const allowed = await join(active.user, soon.id);
    expect(allowed.outcome).toBe("ALLOWED");
    expect(decryptField(allowed.cipher!)).toBe(MEETING);
    const notOpen = await join(active.user, later.id);
    expect(notOpen.outcome).toBe("NOT_OPEN");
    expect(notOpen.cipher).toBeNull();
    expect((await join(paused.user, soon.id)).outcome).toBe(
      "MEMBERSHIP_INACTIVE",
    );
    expect((await join(active.user, draft.id)).outcome).toBe("NOT_FOUND");
    expect((await join(outsider.user, soon.id)).outcome).toBe("NOT_FOUND");
  });
});

describe("MEMBER context (M03-D09)", () => {
  it("writes only for the verified membership", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const mine = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "member-mine",
      code: `HV${tag()}`,
    });
    const other = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "member-other",
      code: `HV${tag()}`,
    });
    const joinedAt = new Date("2030-01-01T00:00:00Z");
    const myMembership = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: mine.student.id,
      joinedAt,
    });
    const otherMembership = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: other.student.id,
      joinedAt,
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date("2030-06-01T12:00:00Z"),
      status: "CANCELLED",
    });
    const actor = studentActor(mine.user);

    const code = await memberTransaction(
      actor,
      myMembership.id,
      async (scope) => {
        expect(scope.workspaceId).toBe(a.workspaceId);
        await scope.tx.lessonJoinEvent.create({
          data: {
            workspaceId: scope.workspaceId,
            lessonId: lesson.id,
            membershipId: scope.membershipId,
            outcome: "DENIED_STATUS",
          },
        });
        // Không đọc được bảng Lesson trong ngữ cảnh MEMBER.
        expect(
          await scope.tx.lesson.findMany({ where: { id: lesson.id } }),
        ).toHaveLength(0);
        return nextAbsenceCode(scope.tx, scope.workspaceId);
      },
    );
    expect(code).toMatch(/^BV\d{3,}$/);

    await expect(
      memberTransaction(actor, otherMembership.id, async () => "never"),
    ).rejects.toMatchObject({ code: "MEMBERSHIP_NOT_FOUND" });

    // Ghi hộ membership khác trong ngữ cảnh của mình bị RLS chặn.
    await expect(
      memberTransaction(actor, myMembership.id, (scope) =>
        scope.tx.lessonJoinEvent.create({
          data: {
            workspaceId: scope.workspaceId,
            lessonId: lesson.id,
            membershipId: otherMembership.id,
            outcome: "DENIED_STATUS",
          },
        }),
      ),
    ).rejects.toThrow();
  });
});

describe("membership history correction (STUDENT-043, F-03)", () => {
  it("allows voiding a change once and keeps other columns immutable", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const { student } = await m03Student(owner, {
      workspaceId: a.workspaceId,
      suffix,
      name: "history",
      code: `HV${tag()}`,
    });
    const membership = await m03Membership(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      studentId: student.id,
      joinedAt: new Date("2030-01-01T00:00:00Z"),
      history: [{ toStatus: "PAUSED", at: new Date("2030-02-01T00:00:00Z") }],
    });
    const pause = await owner.membershipChange.findFirstOrThrow({
      where: { membershipId: membership.id, toStatus: "PAUSED" },
    });
    const write = (work: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
      teacherTransaction(teacherActor(a), { write: true }, ({ tx }) =>
        work(tx),
      );

    await write((tx) =>
      tx.membershipChange.update({
        where: { id: pause.id },
        data: { voidedAt: new Date(), voidReason: "Ghi nhầm ngày" },
      }),
    );
    await expect(
      write((tx) =>
        tx.membershipChange.update({
          where: { id: pause.id },
          data: { voidedAt: new Date(), voidReason: "Lần hai" },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      write((tx) =>
        tx.membershipChange.update({
          where: { id: pause.id },
          data: { effectiveAt: new Date() },
        }),
      ),
    ).rejects.toThrow();
    await expect(
      write((tx) =>
        tx.membershipChange.create({
          data: {
            workspaceId: a.workspaceId,
            membershipId: membership.id,
            toStatus: "ACTIVE",
            source: "BOGUS_SOURCE",
            effectiveAt: new Date(),
          },
        }),
      ),
    ).rejects.toThrow();
    // Bản sửa trỏ bản bị sửa (correctsId bắt buộc với HISTORY_CORRECTION).
    await write((tx) =>
      tx.membershipChange.create({
        data: {
          workspaceId: a.workspaceId,
          membershipId: membership.id,
          fromStatus: "ACTIVE",
          toStatus: "PAUSED",
          source: "HISTORY_CORRECTION",
          correctsId: pause.id,
          effectiveAt: new Date("2030-02-03T00:00:00Z"),
          reason: "Ngày đúng",
        },
      }),
    );
  });

  it("keeps revision tables append-only", async () => {
    const klass = await m03Class(owner, {
      workspaceId: a.workspaceId,
      teacherId: a.userId,
      tag: tag(),
    });
    const lesson = await m03Lesson(owner, {
      workspaceId: a.workspaceId,
      classId: klass.id,
      teacherId: a.userId,
      startsAt: new Date("2030-07-01T12:00:00Z"),
      status: "CANCELLED",
    });
    const revision = await teacherTransaction(
      teacherActor(a),
      { write: true },
      ({ tx }) =>
        tx.lessonRevision.create({
          data: {
            workspaceId: a.workspaceId,
            lessonId: lesson.id,
            version: 0,
            kind: "CREATED",
            actorId: a.userId,
          },
        }),
    );
    await expect(
      owner.lessonRevision.update({
        where: { id: revision.id },
        data: { reason: "sửa" },
      }),
    ).rejects.toThrow();
  });
});
