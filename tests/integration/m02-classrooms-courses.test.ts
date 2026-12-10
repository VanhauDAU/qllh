import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@qllh/database";
import {
  archiveCourse,
  createCourse,
  deleteCourse,
  getCourse,
  listCourses,
  provisionTeacher,
  restoreCourse,
  updateCourse,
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
const actor = (value: typeof teacher) => ({
  id: value.userId,
  role: "TEACHER" as const,
  requestId: ids.requestId,
});

beforeAll(async () => {
  const adminId = await fixtureAdmin(suffix);
  for (const [index, label] of ["course-a", "course-b"].entries()) {
    const value = await provisionTeacher(
      { id: adminId, role: "ADMIN", requestId: ids.requestId },
      {
        name: `Giáo viên ${label}`,
        email: ids.email(label),
        phoneE164: `+849${String(Date.now()).slice(-7)}${index}`,
        workspaceName: `Lớp ${label} ${suffix}`,
        workspaceSlug: `it-${label}-${suffix}`,
      },
    );
    if (index === 0) teacher = value;
    else other = value;
  }
});

afterAll(async () => {
  await cleanupFixtures(suffix);
  await owner.$disconnect();
  await db.$disconnect();
});

describe("M02 classrooms courses", () => {
  it("creates, searches, updates, archives and restores with workspace isolation", async () => {
    const name = `Giao tiếp ${suffix}`;
    const created = await createCourse(actor(teacher), {
      name,
      description: "Cơ bản",
    });
    expect(created.code).toMatch(/^KH\d{3,}$/);
    expect((await listCourses(actor(other), { q: suffix })).items).toHaveLength(
      0,
    );
    expect(
      (await listCourses(actor(teacher), { q: "giao tiep" })).items.some(
        (row) => row.id === created.id,
      ),
    ).toBe(true);
    const updated = await updateCourse(actor(teacher), created.id, {
      name: `${name} nâng cao`,
      description: "",
      expectedVersion: created.version,
    });
    expect(updated.version).toBe(created.version + 1);
    await expect(
      updateCourse(actor(teacher), created.id, {
        name,
        expectedVersion: created.version,
      }),
    ).rejects.toMatchObject({ code: "STALE_VERSION" });
    const archived = await archiveCourse(actor(teacher), created.id, {
      expectedVersion: updated.version,
    });
    expect(archived.status).toBe("ARCHIVED");
    const restored = await restoreCourse(actor(teacher), created.id, {
      expectedVersion: archived.version,
    });
    expect(restored.status).toBe("ACTIVE");
    const usage = await owner.workspaceUsage.findUniqueOrThrow({
      where: { workspaceId: teacher.workspaceId },
    });
    expect(usage.courseCount).toBe(1);
    const events = await owner.outboxEvent.findMany({
      where: { dedupeKey: { startsWith: `m02.course.created:${created.id}:` } },
    });
    expect(events).toHaveLength(1);
  });

  it("archives and restores once when two requests share a version (COURSE-002)", async () => {
    const usage = () =>
      owner.workspaceUsage
        .findUniqueOrThrow({ where: { workspaceId: teacher.workspaceId } })
        .then((row) => row.courseCount);
    const created = await createCourse(actor(teacher), {
      name: `Đồng thời ${suffix}`,
    });
    const start = await usage();
    const archive = await Promise.allSettled(
      [0, 1].map(() =>
        archiveCourse(actor(teacher), created.id, {
          expectedVersion: created.version,
        }),
      ),
    );
    expect(archive.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(archive.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "STALE_VERSION" },
    });
    expect(await usage()).toBe(start - 1);

    const archived = await getCourse(actor(teacher), created.id);
    const restore = await Promise.allSettled(
      [0, 1].map(() =>
        restoreCourse(actor(teacher), created.id, {
          expectedVersion: archived.version,
        }),
      ),
    );
    expect(restore.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(restore.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "STALE_VERSION" },
    });
    expect(await usage()).toBe(start);
  });

  it("rejects duplicate active names and keeps sequential codes", async () => {
    const name = `Trùng ${suffix}`;
    const first = await createCourse(actor(teacher), { name });
    await expect(createCourse(actor(teacher), { name })).rejects.toMatchObject({
      code: "COURSE_NAME_TAKEN",
    });
    const second = await createCourse(actor(teacher), { name: `${name} 2` });
    expect(Number(second.code.slice(2))).toBe(Number(first.code.slice(2)) + 1);
  });
  it("deletes a course that has never had a class", async () => {
    const row = await createCourse(actor(teacher), { name: `Xóa ${suffix}` });
    const deleted = await deleteCourse(actor(teacher), row.id, {
      expectedVersion: row.version,
    });
    expect(deleted.id).toBe(row.id);
    expect(await owner.course.findUnique({ where: { id: row.id } })).toBeNull();
    expect(
      await owner.outboxEvent.count({
        where: {
          type: "m02.course.deleted",
          dedupeKey: `m02.course.deleted:${row.id}:1`,
        },
      }),
    ).toBe(1);
  });
  it("reads one course with class counts and hides it from other workspaces", async () => {
    const row = await createCourse(actor(teacher), {
      name: `Chi tiết ${suffix}`,
      description: "Mô tả",
    });
    const detail = await getCourse(actor(teacher), row.id);
    expect(detail).toMatchObject({
      id: row.id,
      code: row.code,
      description: "Mô tả",
      classCount: 0,
      classesByStatus: { DRAFT: 0, ACTIVE: 0, COMPLETED: 0, ARCHIVED: 0 },
    });
    expect(detail).not.toHaveProperty("workspaceId");
    await expect(getCourse(actor(other), row.id)).rejects.toMatchObject({
      code: "COURSE_NOT_FOUND",
      status: 404,
    });
  });
});
