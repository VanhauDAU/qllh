import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  completeClass,
  getLessonPlan,
  programContentHash,
  provisionTeacher,
  runProgramAction,
  runProgramReleases,
  saveLessonPlan,
  updateLesson,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";
import { m03Class, m03Lesson } from "../support/m03-fixtures";
import { cleanupM04 } from "../support/m04-fixtures";
import { act, preparedAction } from "../support/program-fixtures";

/*
 * Tranh chấp công bố chương trình (thiết kế 14.2, AC04/AC08): mỗi nhóm chạy
 * đúng 20 vòng, chỉ chấp nhận các kết cục đã định nghĩa và sau mỗi vòng kiểm
 * bất biến dữ liệu. Cuối tệp: diễn tập chuyển dữ liệu cũ bằng đúng đoạn SQL của
 * migration.
 */
const ROUNDS = 20;
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let teacher: { userId: string; workspaceId: string };
let classId = "";
let slot = 0;
let dueSlot = 0;

const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const codeOf = (error: unknown) => (error as { code?: string }).code;
const text = (content: string) => ({
  title: "Bài",
  content,
  teacherNote: "riêng",
});
async function newClass(tag: string) {
  return (
    await m03Class(owner, {
      workspaceId: teacher.workspaceId,
      teacherId: teacher.userId,
      tag: `${suffix}${tag}`,
    })
  ).id;
}
async function prepared(content: string, klass = classId, startsAt?: Date) {
  const row = await m03Lesson(owner, {
    workspaceId: teacher.workspaceId,
    classId: klass,
    teacherId: teacher.userId,
    startsAt: startsAt ?? new Date(Date.now() + 10 * DAY + slot++ * 2 * HOUR),
  });
  await saveLessonPlan(actor(), row.id, {
    ...text(content),
    expectedVersion: 0,
  });
  return row;
}
const beforeStart = { mode: "BEFORE_START", offsetMinutes: 60 } as const;
async function makeDue(lessonId: string) {
  await owner.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    const past = new Date(Date.now() - 400 * DAY - dueSlot++ * 29 * HOUR);
    const startsAt = new Date(past.getTime() + HOUR);
    await tx.lesson.update({
      where: { id: lessonId },
      data: { startsAt, endsAt: new Date(startsAt.getTime() + HOUR) },
    });
    await tx.lessonPlanRelease.updateMany({
      where: { lessonId, status: "PENDING" },
      data: { dueAt: past, nextAttemptAt: past },
    });
  });
}
async function scheduledDue(content: string, klass = classId) {
  const row = await prepared(content, klass);
  await act(actor(), klass, row.id, "SCHEDULE", { release: beforeStart });
  await makeDue(row.id);
  return row;
}
const tick = () => runProgramReleases(ids.requestId);

/** Kết quả từng bên: "ok" hoặc mã lỗi. */
async function race(...works: Array<() => Promise<unknown>>) {
  const settled = await Promise.allSettled(works.map((work) => work()));
  return settled.map((item) =>
    item.status === "fulfilled" ? "ok" : (codeOf(item.reason) ?? "UNKNOWN"),
  );
}

/** Bất biến mục 9.6: con trỏ, số bản, lịch chờ và phiên bản luôn khớp nhau. */
async function stateOf(lessonId: string) {
  const [publication, revisions, releases] = await Promise.all([
    owner.lessonPlanPublication.findUniqueOrThrow({
      where: { lessonId },
      include: { currentRevision: true },
    }),
    owner.lessonPlanPublicRevision.findMany({
      where: { lessonId },
      orderBy: { revisionNo: "asc" },
    }),
    owner.lessonPlanRelease.findMany({ where: { lessonId } }),
  ]);
  expect(revisions.map((row) => row.revisionNo)).toEqual(
    revisions.map((_, index) => index + 1),
  );
  expect(publication.lastRevisionNo).toBe(revisions.length);
  for (const row of revisions)
    expect(programContentHash(row)).toBe(row.contentHash);
  const pending = releases.filter((row) => row.status === "PENDING");
  expect(pending.length).toBeLessThanOrEqual(1);
  expect(publication.visibility === "NEVER").toBe(
    publication.currentRevision === null,
  );
  return { publication, revisions, releases, pending };
}
const request = async (
  lessonIds: string[],
  action: Parameters<typeof act>[3],
  klass = classId,
  options: Parameters<typeof act>[4] = {},
) => {
  const { body, preview } = await preparedAction(
    actor(),
    klass,
    lessonIds,
    action,
    options,
  );
  expect(preview.previewToken).toBeTruthy();
  return () =>
    runProgramAction(
      actor(),
      klass,
      { ...body, previewToken: preview.previewToken },
      { idempotencyKey: randomUUID() },
    );
};

beforeAll(async () => {
  const admin = {
    id: await fixtureAdmin(suffix),
    role: "ADMIN" as const,
    requestId: ids.requestId,
  };
  teacher = await provisionTeacher(admin, {
    name: `Giáo viên race ${suffix}`,
    email: ids.email("race"),
    phoneE164: `+847${Date.now().toString().slice(-8)}`,
    workspaceName: `M04 race ${suffix}`,
    workspaceSlug: `it-pubrace-${suffix}`,
  });
  classId = await newClass("a");
});
afterAll(async () => {
  await cleanupM04(owner, [teacher.workspaceId]);
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe(`Tranh chấp công bố (${ROUNDS} vòng mỗi nhóm)`, () => {
  it("AC04: lưu bản soạn ↔ công bố — chỉ mở đúng bản đã xem", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const row = await prepared(`đã xem ${i}`);
      const publish = await request([row.id], "PUBLISH_NOW");
      const [saved, published] = await race(
        () =>
          saveLessonPlan(actor(), row.id, {
            ...text(`chưa xem ${i}`),
            expectedVersion: 1,
          }),
        publish,
      );
      expect(saved).toBe("ok");
      expect(["ok", "LESSON_PLAN_STALE"]).toContain(published);
      const revisions = await owner.lessonPlanPublicRevision.findMany({
        where: { lessonId: row.id },
      });
      expect(revisions.map((item) => item.content)).toEqual(
        published === "ok" ? [`đã xem ${i}`] : [],
      );
    }
  }, 120_000);

  it("hai thiết bị cùng công bố — một thắng, không có bản trùng", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const row = await prepared(`đôi ${i}`);
      const results = await race(
        await request([row.id], "PUBLISH_NOW"),
        await request([row.id], "PUBLISH_NOW"),
      );
      expect(results.sort()).toEqual(["PROGRAM_PUBLICATION_STALE", "ok"]);
      const state = await stateOf(row.id);
      expect(state.revisions).toHaveLength(1);
      expect(state.publication.version).toBe(1);
    }
  }, 120_000);

  it("EX37: hai worker cùng lượt — mở đúng một lần", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const row = await scheduledDue(`worker ${i}`);
      const before = (await stateOf(row.id)).publication.version;
      const [a, b] = await Promise.all([tick(), tick()]);
      expect(a.PUBLISHED + b.PUBLISHED).toBe(1);
      const state = await stateOf(row.id);
      expect(state.publication.visibility).toBe("VISIBLE");
      expect(state.publication.version).toBe(before + 1);
      expect(
        await owner.auditEvent.count({
          where: {
            targetId: row.id,
            action: "m04.program.publication.published",
          },
        }),
      ).toBe(1);
    }
  }, 120_000);

  it("EX11/EX43: worker ↔ hủy hẹn hoặc ẩn — không có trạng thái nửa vời", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const row = await scheduledDue(`hủy ${i}`);
      const cancel = await request([row.id], "CANCEL_PENDING");
      const [, cancelled] = await race(tick, cancel);
      const state = await stateOf(row.id);
      expect(state.pending).toHaveLength(0);
      if (cancelled === "ok") {
        expect(state.publication.visibility).toBe("NEVER");
        expect(state.releases[0]!.status).toBe("CANCELLED");
      } else {
        expect(cancelled).toBe("PROGRAM_PUBLICATION_STALE");
        expect(state.publication.visibility).toBe("VISIBLE");
        expect(state.releases[0]!.status).toBe("PUBLISHED");
      }
    }
    for (let i = 0; i < ROUNDS; i++) {
      const row = await prepared(`mở ${i}`);
      await act(actor(), classId, row.id, "PUBLISH_NOW");
      await saveLessonPlan(actor(), row.id, {
        ...text(`hẹn ${i}`),
        expectedVersion: 1,
      });
      await act(actor(), classId, row.id, "SCHEDULE", {
        release: beforeStart,
      });
      await makeDue(row.id);
      const hide = await request([row.id], "HIDE");
      const [, hidden] = await race(tick, hide);
      const state = await stateOf(row.id);
      expect(state.pending).toHaveLength(0);
      // Ẩn thắng thì không worker nào mở lại được; thua thì giáo viên biết.
      expect([hidden, state.publication.visibility]).toEqual(
        hidden === "ok"
          ? ["ok", "HIDDEN"]
          : ["PROGRAM_PUBLICATION_STALE", "VISIBLE"],
      );
    }
  }, 180_000);

  it("EX20/EX64: worker ↔ dời buổi ra xa — không mở sớm theo giờ mới", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const row = await scheduledDue(`dời ${i}`);
      const current = await getLessonPlan(actor(), row.id);
      const target = new Date(Date.now() + (60 + i) * DAY)
        .toISOString()
        .slice(0, 10);
      const [, moved] = await race(tick, () =>
        updateLesson(actor(), row.id, {
          expectedVersion: current.lesson.version,
          localDate: target,
          startLocal: "09:00",
          reason: "Dời lịch",
        }),
      );
      expect(moved).toBe("ok");
      const state = await stateOf(row.id);
      const lesson = await owner.lesson.findUniqueOrThrow({
        where: { id: row.id },
      });
      if (state.pending[0]) {
        expect(state.publication.visibility).toBe("NEVER");
        expect(state.pending[0].dueAt!.getTime()).toBe(
          lesson.startsAt.getTime() - HOUR,
        );
      } else expect(state.publication.visibility).toBe("VISIBLE");
    }
  }, 120_000);

  it("EX32/EX33: worker ↔ kết thúc lớp, khóa workspace — lịch luôn kết thúc", async () => {
    await owner.workspaceUsage.update({
      where: { workspaceId: teacher.workspaceId },
      data: { classCount: { increment: ROUNDS } },
    });
    for (let i = 0; i < ROUNDS; i++) {
      const klass = await newClass(`k${i}`);
      const row = await scheduledDue(`lớp ${i}`, klass);
      const version = (
        await owner.classroom.findUniqueOrThrow({ where: { id: klass } })
      ).version;
      const [, completed] = await race(tick, () =>
        completeClass(actor(), klass, {
          expectedVersion: version,
          completionMode: "RESULTS_ONLY",
          confirm: true,
        }),
      );
      expect(completed).toBe("ok");
      const state = await stateOf(row.id);
      expect(state.pending).toHaveLength(0);
      expect(state.releases[0]!.status).toBe(
        state.publication.visibility === "VISIBLE" ? "PUBLISHED" : "CANCELLED",
      );
    }
    for (let i = 0; i < ROUNDS; i++) {
      const row = await scheduledDue(`khóa ${i}`);
      const setStatus = (status: "LOCKED" | "ACTIVE") =>
        owner.workspace.update({
          where: { id: teacher.workspaceId },
          data: { status },
        });
      const [, locked] = await race(tick, () => setStatus("LOCKED"));
      expect(locked).toBe("ok");
      await setStatus("ACTIVE");
      const state = await stateOf(row.id);
      expect(state.pending).toHaveLength(0);
      expect(state.releases[0]!.status).toBe(
        state.publication.visibility === "VISIBLE" ? "PUBLISHED" : "CANCELLED",
      );
    }
  }, 240_000);

  it("EX49/EX57: hàng loạt ↔ một buổi — không mở dở lô, không deadlock", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const rows = [
        await prepared(`lô a${i}`),
        await prepared(`lô b${i}`),
        await prepared(`lô c${i}`),
      ];
      const lessonIds = rows.map((row) => row.id);
      // Thứ tự gửi ngược nhau: khóa vẫn phải cùng một thứ tự.
      const results = await race(
        await request(lessonIds, "PUBLISH_NOW"),
        await request([...lessonIds].reverse().slice(0, 2), "PUBLISH_NOW"),
        await request([lessonIds[1]!], "PUBLISH_NOW"),
      );
      expect(results).toContain("ok");
      expect(
        results.every(
          (item) => item === "ok" || item === "PROGRAM_PUBLICATION_STALE",
        ),
      ).toBe(true);
      const published = await owner.lessonPlanPublication.findMany({
        where: { lessonId: { in: lessonIds } },
        select: { lessonId: true },
      });
      const open = new Set(published.map((row) => row.lessonId));
      expect(results[0] === "ok" ? open.size : 3).toBe(3);
      if (results[1] === "ok") expect(open.has(lessonIds[2]!)).toBe(true);
      for (const id of open) await stateOf(id);
    }
  }, 180_000);
});

describe("AC12: chuyển dữ liệu cũ (mục 11.2)", () => {
  it("chốt đúng phần học viên đang xem, không chép bước dạy/ghi chú riêng, giữ nguyên bản soạn (rollback sau đó)", async () => {
    const sql = readFileSync(
      "backend/database/prisma/migrations/202612240002_m04_program_publication/migration.sql",
      "utf8",
    );
    const block = sql.slice(sql.indexOf("-- --- 4."), sql.indexOf("-- --- 5."));
    const guard = block.indexOf("DO $$");
    expect(guard).toBeGreaterThan(0);
    const statements = [
      ...block
        .slice(0, guard)
        .split("\n")
        .filter((line) => !line.trimStart().startsWith("--"))
        .join("\n")
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean),
      block.slice(guard),
    ];
    expect(statements).toHaveLength(6);
    const klass = await newClass("mg");
    const quiet = await newClass("mq");
    const make = (
      status: "DRAFT" | "SCHEDULED" | "COMPLETED" | "CANCELLED",
      data: Record<string, unknown> | null,
    ) =>
      m03Lesson(owner, {
        workspaceId: teacher.workspaceId,
        classId: klass,
        teacherId: teacher.userId,
        status,
        startsAt: new Date(Date.now() + 200 * DAY + slot++ * 3 * HOUR),
      }).then(async (row) => {
        if (data)
          await owner.lessonPlan.create({
            data: {
              workspaceId: teacher.workspaceId,
              lessonId: row.id,
              version: 4,
              createdById: teacher.userId,
              updatedById: teacher.userId,
              ...data,
            },
          });
        return row.id;
      });
    const cases = {
      open: await make("SCHEDULED", {
        title: "  Bài cũ ",
        content: "Dòng 1\r\nDòng 2",
        steps: [{ title: "Khởi động", minutes: 5, note: "ĐÁP ÁN" }],
        teacherNote: "RIÊNG",
      }),
      done: await make("COMPLETED", { objectives: "Mục tiêu" }),
      cancelled: await make("CANCELLED", { content: "Đã hủy" }),
      draft: await make("DRAFT", { content: "Lịch nháp" }),
      privateOnly: await make("SCHEDULED", {
        content: " \n",
        steps: [{ title: "Chỉ bước", minutes: 5, note: "" }],
        teacherNote: "RIÊNG",
      }),
      none: await make("SCHEDULED", null),
    };
    const idsOf = Object.values(cases);
    for (const [id, overview] of [
      [klass, "Tổng quan cũ"],
      [quiet, "  "],
    ] as const)
      await owner.classSyllabus.create({
        data: {
          workspaceId: teacher.workspaceId,
          classId: id,
          overview,
          version: 2,
          updatedById: teacher.userId,
        },
      });
    const draftsBefore = await owner.lessonPlan.findMany({
      where: { lessonId: { in: idsOf } },
      orderBy: { lessonId: "asc" },
    });
    const ROLLBACK = new Error("rollback");
    await owner
      .$transaction(
        async (tx) => {
          // Dựng lại trạng thái trước migration: các bảng mới còn trống.
          await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
          for (const table of [
            "LessonPlanRelease",
            "LessonPlanPublication",
            "LessonPlanPublicRevision",
            "ClassSyllabusPublication",
            "ClassSyllabusPublicRevision",
          ])
            await tx.$executeRawUnsafe(`DELETE FROM "${table}"`);
          await tx.$executeRaw`SET LOCAL session_replication_role = origin`;
          for (const statement of statements)
            await tx.$executeRawUnsafe(statement);
          const revisions = await tx.lessonPlanPublicRevision.findMany({
            where: { lessonId: { in: idsOf } },
          });
          const by = new Map(revisions.map((row) => [row.lessonId, row]));
          expect([...by.keys()].sort()).toEqual(
            [cases.open, cases.done, cases.cancelled].sort(),
          );
          const open = by.get(cases.open)!;
          expect(open).toMatchObject({
            revisionNo: 1,
            sourceDraftVersion: 4,
            origin: "MIGRATION",
            createdById: null,
            title: "Bài cũ",
            content: "Dòng 1\nDòng 2",
          });
          expect(JSON.stringify(revisions)).not.toMatch(/ĐÁP ÁN|RIÊNG/);
          for (const row of revisions)
            expect(row.contentHash).toBe(programContentHash(row));
          const publications = await tx.lessonPlanPublication.findMany({
            where: { lessonId: { in: idsOf } },
          });
          expect(publications).toHaveLength(3);
          expect(
            publications.every(
              (row) =>
                row.visibility === "VISIBLE" &&
                row.version === 1 &&
                row.currentRevisionId === by.get(row.lessonId)!.id,
            ),
          ).toBe(true);
          const overviews = await tx.classSyllabusPublicRevision.findMany({
            where: { classId: { in: [klass, quiet] } },
          });
          expect(overviews.map((row) => row.overview)).toEqual([
            "Tổng quan cũ",
          ]);
          // Không lịch hẹn, không thông báo, không outbox nào sinh ra.
          expect(await tx.lessonPlanRelease.count()).toBe(0);
          expect(
            await tx.auditEvent.count({
              where: {
                targetId: cases.open,
                action: "m04.program.publication.migrated",
              },
            }),
          ).toBe(1);
          expect(
            await tx.lessonPlan.findMany({
              where: { lessonId: { in: idsOf } },
              orderBy: { lessonId: "asc" },
            }),
          ).toEqual(draftsBefore);
          throw ROLLBACK;
        },
        { timeout: 30_000 },
      )
      .catch((error) => {
        if (error !== ROLLBACK) throw error;
      });
  });
});
