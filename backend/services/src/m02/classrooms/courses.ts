import { z } from "zod";
import {
  DomainError,
  courseInputSchema,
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
  type M02Actor,
} from "../shared";

const idSchema = z.string().min(1);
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
    throw m02Error("CLASS_STATE_INVALID", undefined, 400);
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
        if (!current) throw new DomainError("NOT_FOUND", undefined, 404);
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
        if (!result.count) throw m02Error("CLASS_STATE_INVALID");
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
      if (!current) throw new DomainError("NOT_FOUND", undefined, 404);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "ACTIVE") throw m02Error("COURSE_ARCHIVED");
      const open = await tx.classroom.count({
        where: { workspaceId, courseId, status: { in: ["DRAFT", "ACTIVE"] } },
      });
      if (open) throw m02Error("COURSE_HAS_OPEN_CLASSES");
      const course = await tx.course.update({
        where: { id: courseId },
        data: {
          status: "ARCHIVED",
          archivedAt: await dbNow(tx),
          version: { increment: 1 },
        },
      });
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
        if (!current) throw new DomainError("NOT_FOUND", undefined, 404);
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "ARCHIVED")
          throw m02Error("CLASS_STATE_INVALID");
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
        const course = await tx.course.update({
          where: { id: courseId },
          data: {
            status: "ACTIVE",
            archivedAt: null,
            version: { increment: 1 },
          },
        });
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
