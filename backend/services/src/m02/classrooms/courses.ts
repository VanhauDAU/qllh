import { z } from "zod";
import {
  courseInputSchema,
  DomainError,
  courseUpdateSchema,
  M02_LIMITS,
  normalizeName,
  toSearchText,
} from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import {
  dbNow,
  M02_EVENTS,
  mapM02UniqueViolation,
  m02Error,
  nextCode,
  teacherTransaction,
  withCapacityLock,
  type M02Actor,
} from "../shared";

const idSchema = z.string().min(1);

/**
 * Một request khác đã đổi khóa học giữa lúc đọc và lúc ghi (COURSE-002/003):
 * trả cùng mã xung đột phiên bản như khi `expectedVersion` đã cũ.
 */
function staleCourse(expected: number): never {
  throw new DomainError("STALE_VERSION", undefined, 409, { expected });
}
const commandSchema = z.object({ expectedVersion: z.number().int().min(0) });
const listSchema = z.object({
  q: z.string().trim().max(150).optional(),
  status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(M02_LIMITS.pageSizeMax).default(20),
});

function safeCursor(cursor: string | undefined) {
  if (!cursor) return undefined;
  try {
    const parsed = z
      .tuple([z.string(), z.string()])
      .parse(JSON.parse(Buffer.from(cursor, "base64url").toString()));
    if (Number.isNaN(new Date(parsed[0]).getTime()))
      throw new Error("INVALID_CURSOR");
    return parsed;
  } catch {
    throw m02Error("INVALID_CURSOR", undefined, 400);
  }
}

function cursorFor(createdAt: Date, id: string) {
  return Buffer.from(JSON.stringify([createdAt.toISOString(), id])).toString(
    "base64url",
  );
}

async function auditCourse(
  tx: Parameters<typeof writeAudit>[0],
  actor: M02Actor,
  workspaceId: string,
  event: (typeof M02_EVENTS)[keyof typeof M02_EVENTS],
  course: { id: string; version: number; code: string; status: string },
) {
  await writeAudit(tx, {
    actorId: actor.id,
    action: event,
    targetType: "Course",
    targetId: course.id,
    workspaceId,
    after: {
      code: course.code,
      status: course.status,
      version: course.version,
    },
    requestId: actor.requestId,
  });
  await writeOutbox(tx, {
    type: event,
    dedupeKey: `${event}:${course.id}:${course.version}`,
    payload: { workspaceId, courseId: course.id, version: course.version },
  });
}

export async function listCourses(actor: M02Actor, rawInput: unknown) {
  const input = listSchema.parse(rawInput);
  const cursor = safeCursor(input.cursor);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.course.findMany({
        where: {
          workspaceId,
          ...(input.status ? { status: input.status } : {}),
          ...(input.q
            ? { searchText: { contains: toSearchText(input.q) } }
            : {}),
          ...(cursor
            ? {
                OR: [
                  { createdAt: { lt: new Date(cursor[0]) } },
                  { createdAt: new Date(cursor[0]), id: { lt: cursor[1] } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: input.limit + 1,
        include: { _count: { select: { classrooms: true } } },
      });
      const hasMore = rows.length > input.limit;
      const items = rows.slice(0, input.limit).map(({ _count, ...row }) => ({
        ...row,
        classCount: _count.classrooms,
      }));
      const last = items.at(-1);
      return {
        items,
        nextCursor: hasMore && last ? cursorFor(last.createdAt, last.id) : null,
      };
    },
  );
}

/** Chi tiết một khóa học trong workspace hiện tại, kèm số lớp theo trạng thái. */
export async function getCourse(actor: M02Actor, courseId: string) {
  idSchema.parse(courseId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.course.findFirst({
        where: { workspaceId, id: courseId },
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          status: true,
          version: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      if (!row) throw m02Error("COURSE_NOT_FOUND", undefined, 404);
      const groups = await tx.classroom.groupBy({
        by: ["status"],
        where: { workspaceId, courseId },
        _count: { _all: true },
      });
      const classesByStatus = {
        DRAFT: 0,
        ACTIVE: 0,
        COMPLETED: 0,
        ARCHIVED: 0,
      };
      for (const group of groups)
        classesByStatus[group.status] = group._count._all;
      return {
        ...row,
        classCount: groups.reduce((sum, group) => sum + group._count._all, 0),
        classesByStatus,
      };
    },
  );
}

export async function createCourse(actor: M02Actor, rawInput: unknown) {
  const input = courseInputSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        const limit = await tx.workspaceLimit.findUnique({
          where: { workspaceId },
        });
        const usage = await tx.workspaceUsage.updateMany({
          where: {
            workspaceId,
            courseCount: { lt: limit?.courseLimit ?? 100 },
          },
          data: { courseCount: { increment: 1 } },
        });
        if (!usage.count) throw m02Error("COURSE_LIMIT_REACHED");
        const code = await nextCode(tx, workspaceId, "KH");
        const course = await tx.course.create({
          data: {
            workspaceId,
            code,
            name: input.name,
            normalizedName: normalizeName(input.name),
            searchText: toSearchText(input.name, code),
            description: input.description,
            createdById: actor.id,
          },
        });
        await auditCourse(
          tx,
          actor,
          workspaceId,
          M02_EVENTS.courseCreated,
          course,
        );
        return course;
      },
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function updateCourse(
  actor: M02Actor,
  courseId: string,
  rawInput: unknown,
) {
  idSchema.parse(courseId);
  const input = courseUpdateSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        const current = await tx.course.findFirst({
          where: { id: courseId, workspaceId },
        });
        if (!current) throw m02Error("COURSE_NOT_FOUND", undefined, 404);
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "ACTIVE") throw m02Error("COURSE_ARCHIVED");
        const result = await tx.course.updateMany({
          where: { id: courseId, workspaceId, version: current.version },
          data: {
            name: input.name,
            normalizedName: normalizeName(input.name),
            searchText: toSearchText(input.name, current.code),
            description: input.description,
            version: { increment: 1 },
          },
        });
        if (!result.count) staleCourse(input.expectedVersion);
        const course = (await tx.course.findUnique({
          where: { id: courseId },
        }))!;
        await auditCourse(
          tx,
          actor,
          workspaceId,
          M02_EVENTS.courseUpdated,
          course,
        );
        return course;
      },
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function archiveCourse(
  actor: M02Actor,
  courseId: string,
  rawInput: unknown,
) {
  idSchema.parse(courseId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const current = await tx.course.findFirst({
        where: { id: courseId, workspaceId },
      });
      if (!current) throw m02Error("COURSE_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "ACTIVE") throw m02Error("COURSE_ARCHIVED");
      const open = await tx.classroom.count({
        where: { workspaceId, courseId, status: { in: ["DRAFT", "ACTIVE"] } },
      });
      if (open) throw m02Error("COURSE_HAS_OPEN_CLASSES");
      // Ghi có điều kiện theo version/trạng thái: hai request cùng version chỉ
      // một request được trừ courseCount (COURSE-002).
      const result = await tx.course.updateMany({
        where: {
          id: courseId,
          workspaceId,
          version: current.version,
          status: "ACTIVE",
        },
        data: {
          status: "ARCHIVED",
          archivedAt: await dbNow(tx),
          version: { increment: 1 },
        },
      });
      if (!result.count) staleCourse(input.expectedVersion);
      const course = (await tx.course.findUnique({
        where: { id: courseId },
      }))!;
      await tx.workspaceUsage.update({
        where: { workspaceId },
        data: { courseCount: { decrement: 1 } },
      });
      await auditCourse(
        tx,
        actor,
        workspaceId,
        M02_EVENTS.courseArchived,
        course,
      );
      return course;
    },
  );
}

export async function restoreCourse(
  actor: M02Actor,
  courseId: string,
  rawInput: unknown,
) {
  idSchema.parse(courseId);
  const input = commandSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        const current = await tx.course.findFirst({
          where: { id: courseId, workspaceId },
        });
        if (!current) throw m02Error("COURSE_NOT_FOUND", undefined, 404);
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "ARCHIVED")
          throw m02Error("CLASS_STATE_INVALID");
        // Ghi có điều kiện trước rồi mới cộng courseCount: hai request cùng
        // version chỉ một request được cộng (COURSE-002).
        const result = await tx.course.updateMany({
          where: {
            id: courseId,
            workspaceId,
            version: current.version,
            status: "ARCHIVED",
          },
          data: {
            status: "ACTIVE",
            archivedAt: null,
            version: { increment: 1 },
          },
        });
        if (!result.count) staleCourse(input.expectedVersion);
        const limit = await tx.workspaceLimit.findUnique({
          where: { workspaceId },
        });
        const usage = await tx.workspaceUsage.updateMany({
          where: {
            workspaceId,
            courseCount: { lt: limit?.courseLimit ?? 100 },
          },
          data: { courseCount: { increment: 1 } },
        });
        if (!usage.count) throw m02Error("COURSE_LIMIT_REACHED");
        const course = (await tx.course.findUnique({
          where: { id: courseId },
        }))!;
        await auditCourse(
          tx,
          actor,
          workspaceId,
          M02_EVENTS.courseRestored,
          course,
        );
        return course;
      },
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

/** Xóa chỉ khi khóa chưa từng có lớp; lịch sử audit giữ bất biến sau khi xóa lớp nháp. */
export async function deleteCourse(
  actor: M02Actor,
  courseId: string,
  rawInput: unknown,
) {
  idSchema.parse(courseId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [] }, async () => {
      const current = await tx.course.findFirst({
        where: { workspaceId, id: courseId },
      });
      if (!current) throw m02Error("COURSE_NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (await tx.classroom.count({ where: { workspaceId, courseId } }))
        throw m02Error("COURSE_HAS_CLASSES");
      const history = await tx.auditEvent.findMany({
        where: {
          workspaceId,
          targetType: "Classroom",
          action: { in: [M02_EVENTS.classCreated, M02_EVENTS.classCloned] },
        },
        select: { targetId: true, after: true },
      });
      const legacyIds: string[] = [];
      for (const record of history) {
        const after =
          record.after &&
          typeof record.after === "object" &&
          !Array.isArray(record.after)
            ? (record.after as Record<string, unknown>)
            : {};
        if (after.courseId === courseId) throw m02Error("COURSE_HAS_CLASSES");
        if (!after.courseId && record.targetId) legacyIds.push(record.targetId);
      }
      if (legacyIds.length) {
        const existing = await tx.classroom.findMany({
          where: { workspaceId, id: { in: legacyIds } },
          select: { id: true },
        });
        const present = new Set(existing.map((row) => row.id));
        if (legacyIds.some((id) => !present.has(id)))
          throw m02Error("COURSE_HAS_CLASSES");
      }
      const result = await tx.course.deleteMany({
        where: { workspaceId, id: courseId, version: current.version },
      });
      if (!result.count) staleCourse(input.expectedVersion);
      if (current.status === "ACTIVE")
        await tx.workspaceUsage.update({
          where: { workspaceId },
          data: { courseCount: { decrement: 1 } },
        });
      await auditCourse(tx, actor, workspaceId, M02_EVENTS.courseDeleted, {
        ...current,
        version: current.version + 1,
      });
      return { id: courseId };
    }),
  );
}
