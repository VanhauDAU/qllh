import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  activateClass,
  assertSeatAvailable,
  archiveClass,
  changeClassCapacity,
  cloneClass,
  completeClass,
  completionPreview,
  createClass,
  createCourse,
  getClassDetail,
  listClasses,
  nextCode,
  provisionTeacher,
  reopenClass,
  restoreClass,
  teacherTransaction,
  withCapacityLock,
} from "@qllh/services";
import {
  cleanupFixtures,
  fixtureAdmin,
  fixtureIds,
  owner,
} from "../support/m01-fixtures";

const suffix = randomUUID().slice(0, 8);
const ids = fixtureIds(suffix);
let teacher: { userId: string; workspaceId: string };
let other: { userId: string; workspaceId: string };
let courseId: string;
const actor = () => ({
  id: teacher.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});
const classInput = (name: string) => ({
  courseId,
  name,
  capacity: 10,
  mode: "ONLINE",
  baseFee: "100000",
  timezone: "Asia/Ho_Chi_Minh",
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  teacher = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên ${suffix}`,
      email: ids.email("class"),
      phoneE164: `+849${String(Date.now()).slice(-8)}`,
      workspaceName: `Lớp ${suffix}`,
      workspaceSlug: `it-class-${suffix}`,
    },
  );
  other = await provisionTeacher(
    { id: adminId, role: "ADMIN", requestId: ids.requestId },
    {
      name: `Giáo viên khác ${suffix}`,
      email: ids.email("other-class"),
      phoneE164: `+849${String(Date.now() + 1).slice(-8)}`,
      workspaceName: `Lớp khác ${suffix}`,
      workspaceSlug: `it-other-class-${suffix}`,
    },
  );
  courseId = (await createCourse(actor(), { name: `Khóa ${suffix}` })).id;
});
afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 classrooms classes", () => {
  it("issues sequential class codes under concurrent creation", async () => {
    const rows = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        createClass(actor(), classInput(`Lớp ${suffix} ${i}`)),
      ),
    );
    expect(rows.map((row) => row.code).sort()).toEqual([
      "L001",
      "L002",
      "L003",
      "L004",
    ]);
    const page = await listClasses(actor(), { q: suffix });
    expect(page.items).toHaveLength(4);
    expect(JSON.stringify(page)).not.toContain("meetingUrlCipher");
    const foreignActor = {
      id: other.userId,
      role: "TEACHER" as const,
      requestId: ids.requestId,
    };
    expect((await listClasses(foreignActor, { q: suffix })).items).toHaveLength(
      0,
    );
    await expect(
      getClassDetail(foreignActor, rows[0]!.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("activates, changes capacity and clones without copying link", async () => {
    const created = await createClass(actor(), {
      ...classInput(`Riêng ${suffix}`),
      meetingUrl: "https://example.com/meeting",
    });
    const detail = await getClassDetail(actor(), created.id);
    expect(detail.meetingUrl).toBe("https://example.com/meeting");
    const active = await activateClass(actor(), created.id, {
      expectedVersion: created.version,
    });
    expect(active.status).toBe("ACTIVE");
    const resized = await changeClassCapacity(actor(), created.id, {
      capacity: 2,
      expectedVersion: active.version,
    });
    expect(resized.capacity).toBe(2);
    const clone = await cloneClass(actor(), created.id, {
      expectedVersion: resized.version,
    });
    expect(clone.status).toBe("DRAFT");
    expect(clone.meetingUrl).toBeNull();
    expect(clone.imageAssetId).toBeNull();
    const secondClone = await cloneClass(actor(), created.id, {
      expectedVersion: resized.version,
    });
    expect(secondClone.name).not.toBe(clone.name);
    const preview = await completionPreview(actor(), created.id);
    expect(preview.effects).toContain("m02.membership-snapshot");
    const completed = await completeClass(actor(), created.id, {
      completionMode: "RESULTS_ONLY",
      confirm: true,
      expectedVersion: resized.version,
    });
    expect(completed.status).toBe("COMPLETED");
    const archived = await archiveClass(actor(), created.id, {
      expectedVersion: completed.version,
    });
    expect(archived.status).toBe("ARCHIVED");
    const restored = await restoreClass(actor(), created.id, {
      expectedVersion: archived.version,
    });
    expect(restored.status).toBe("COMPLETED");
    const reopened = await reopenClass(actor(), created.id, {
      expectedVersion: restored.version,
      membershipIds: [],
      reason: "Kiểm tra mở lại",
    });
    expect(reopened.status).toBe("ACTIVE");
  });

  it("never reduces capacity below a concurrent hold", async () => {
    const created = await createClass(actor(), {
      ...classInput(`Tranh chỗ ${suffix}`),
      capacity: 2,
    });
    const active = await activateClass(actor(), created.id, {
      expectedVersion: created.version,
    });
    async function hold(email: string) {
      return teacherTransaction(
        actor(),
        { write: true },
        ({ tx, workspaceId }) =>
          withCapacityLock(
            tx,
            { workspaceId, classIds: [created.id] },
            async (lock) => {
              await assertSeatAvailable(tx, lock, {
                classId: created.id,
                personKey: `e:${email}`,
              });
              const expiresAt = new Date(lock.now.getTime() + 3_600_000);
              const invitation = await tx.invitation.create({
                data: {
                  workspaceId,
                  classId: created.id,
                  code: await nextCode(tx, workspaceId, "LM"),
                  source: "DIRECT",
                  emailNormalized: email,
                  feeSnapshot: 0n,
                  issuedAt: lock.now,
                  expiresAt,
                  issuedById: teacher.userId,
                },
              });
              await tx.seatHold.create({
                data: {
                  workspaceId,
                  classId: created.id,
                  invitationId: invitation.id,
                  personKey: `e:${email}`,
                  emailNormalized: email,
                  expiresAt,
                },
              });
            },
          ),
      );
    }
    await hold(`first-${suffix}@example.com`);
    const results = await Promise.allSettled([
      hold(`second-${suffix}@example.com`),
      changeClassCapacity(actor(), created.id, {
        capacity: 1,
        expectedVersion: active.version,
      }),
    ]);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    const row = await owner.classroom.findUniqueOrThrow({
      where: { id: created.id },
    });
    const held = await owner.seatHold.count({
      where: { classId: created.id, status: "HELD" },
    });
    expect(row.capacity).toBeGreaterThanOrEqual(held);
  });
});
