import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, m02ContextTransaction, tenantTransaction } from "@qllh/database";
import {
  assertSeatAvailable,
  nextCode,
  provisionTeacher,
  teacherTransaction,
  withCapacityLock,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

/*
 * Nền M02: mã tăng dần, coordinator sức chứa, RLS cô lập workspace, trigger
 * cột bất biến và hàm tra cứu công khai. Dữ liệu tạm chứa `suffix`, tự dọn.
 */
const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let phoneSeq = 0;
const phone = () =>
  `+849${String(Date.now()).slice(-6)}${String(phoneSeq++).padStart(2, "0")}`;

type Teacher = { userId: string; workspaceId: string };
let a: Teacher;
let b: Teacher;
const actor = (t: Teacher) => ({
  id: t.userId,
  role: "TEACHER" as const,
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
      workspaceName: `Lớp ${name} ${suffix}`,
      workspaceSlug: `it-${name}-${suffix}`,
    },
  );
}

async function activeClass(t: Teacher, capacity: number) {
  const course = await owner.course.create({
    data: {
      workspaceId: t.workspaceId,
      code: `KH9${String(phoneSeq++).padStart(2, "0")}`,
      name: `Khóa ${suffix}-${phoneSeq}`,
      normalizedName: `khóa ${suffix}-${phoneSeq}`,
      searchText: `khoa ${suffix}`,
      createdById: t.userId,
    },
  });
  return owner.classroom.create({
    data: {
      workspaceId: t.workspaceId,
      courseId: course.id,
      code: `L9${String(phoneSeq++).padStart(2, "0")}`,
      name: `Lớp ${suffix}`,
      normalizedName: `lớp ${suffix}`,
      searchText: `lop ${suffix}`,
      capacity,
      mode: "ONLINE",
      timezone: "Asia/Ho_Chi_Minh",
      status: "ACTIVE",
      publicEnabled: true,
      createdById: t.userId,
    },
  });
}

beforeAll(async () => {
  a = await teacher("m02a");
  b = await teacher("m02b");
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 foundation", () => {
  it("issues unique sequential codes under concurrency", async () => {
    const codes = await Promise.all(
      Array.from({ length: 6 }, () =>
        tenantTransaction(actor(a), a.workspaceId, (tx) =>
          nextCode(tx, a.workspaceId, "DK"),
        ),
      ),
    );
    expect([...codes].sort()).toEqual([
      "DK001",
      "DK002",
      "DK003",
      "DK004",
      "DK005",
      "DK006",
    ]);
  });

  it("isolates courses between workspaces under RLS", async () => {
    await teacherTransaction(actor(a), { write: true }, ({ tx, workspaceId }) =>
      tx.course.create({
        data: {
          workspaceId,
          code: "KH001",
          name: "Giao tiếp",
          normalizedName: "giao tiếp",
          searchText: "giao tiep",
          createdById: a.userId,
        },
      }),
    );
    const seenByB = await teacherTransaction(
      actor(b),
      { write: false },
      ({ tx }) => tx.course.findMany({ where: { code: "KH001" } }),
    );
    expect(seenByB).toHaveLength(0);
    await expect(
      teacherTransaction(actor(b), { write: true }, ({ tx }) =>
        tx.course.create({
          data: {
            workspaceId: a.workspaceId,
            code: "KH777",
            name: "Xâm nhập",
            normalizedName: "xâm nhập",
            searchText: "xam nhap",
            createdById: b.userId,
          },
        }),
      ),
    ).rejects.toThrow();
  });

  it("rejects duplicate live course names", async () => {
    await expect(
      owner.course.create({
        data: {
          workspaceId: a.workspaceId,
          code: "KH002",
          name: "Giao  tiếp",
          normalizedName: "giao tiếp",
          searchText: "giao tiep",
          createdById: a.userId,
        },
      }),
    ).rejects.toThrow();
  });

  it("keeps display codes immutable", async () => {
    const course = await owner.course.findFirstOrThrow({
      where: { workspaceId: a.workspaceId, code: "KH001" },
    });
    await expect(
      owner.course.update({
        where: { id: course.id },
        data: { code: "KH999" },
      }),
    ).rejects.toThrow(/M02_IMMUTABLE_COLUMN/);
  });

  it("lets only one of two concurrent holds take the last seat", async () => {
    const classroom = await activeClass(a, 1);
    const hold = (person: string) =>
      m02ContextTransaction(
        {
          role: "SYSTEM",
          workspaceId: a.workspaceId,
          requestId: ids.requestId,
        },
        (tx) =>
          withCapacityLock(
            tx,
            { workspaceId: a.workspaceId, classIds: [classroom.id] },
            async (lock) => {
              const personKey = `e:${person}`;
              await assertSeatAvailable(tx, lock, {
                classId: classroom.id,
                personKey,
              });
              return tx.seatHold.create({
                data: {
                  workspaceId: a.workspaceId,
                  classId: classroom.id,
                  transferId: `it-${randomUUID()}`,
                  personKey,
                  emailNormalized: person,
                  expiresAt: new Date(lock.now.getTime() + 60_000),
                },
              });
            },
          ),
      );
    const results = await Promise.allSettled([
      hold(ids.email("p1")),
      hold(ids.email("p2")),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason.code).toBe("CLASS_FULL");
  });

  it("does not count expired holds as occupied", async () => {
    const classroom = await activeClass(a, 1);
    await owner.seatHold.create({
      data: {
        workspaceId: a.workspaceId,
        classId: classroom.id,
        transferId: `it-${randomUUID()}`,
        personKey: `e:${ids.email("old")}`,
        emailNormalized: ids.email("old"),
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const left = await m02ContextTransaction(
      { role: "SYSTEM", workspaceId: a.workspaceId, requestId: ids.requestId },
      (tx) =>
        withCapacityLock(
          tx,
          { workspaceId: a.workspaceId, classIds: [classroom.id] },
          (lock) =>
            assertSeatAvailable(tx, lock, {
              classId: classroom.id,
              personKey: `e:${ids.email("new")}`,
            }),
        ),
    );
    expect(left).toBe(0);
  });

  it("resolves a public class only through the narrow lookup function", async () => {
    const classroom = await activeClass(b, 5);
    const rows = await db.$queryRaw<
      Array<{ workspaceId: string; classId: string }>
    >`
      SELECT * FROM m02_public_class(${`it-m02b-${suffix}`}, ${classroom.code})`;
    expect(rows).toEqual([
      { workspaceId: b.workspaceId, classId: classroom.id },
    ]);
    const direct = await db.classroom.findMany({ where: { id: classroom.id } });
    expect(direct).toHaveLength(0);
  });
});
