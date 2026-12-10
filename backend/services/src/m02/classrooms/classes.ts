import { z } from "zod";
import {
  classCapacitySchema,
  classChangeCourseSchema,
  classInputSchema,
  classListQuerySchema,
  classNoteSchema,
  classUpdateSchema,
  normalizeName,
  toSearchText,
} from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import {
  classOccupancy,
  dbNow,
  decryptField,
  encryptField,
  M02_EVENTS,
  mapM02UniqueViolation,
  m02Error,
  nextCode,
  teacherTransaction,
  withCapacityLock,
  type M02Actor,
} from "../shared";
import { Prisma } from "@qllh/database";

const commandSchema = z.object({ expectedVersion: z.number().int().min(0) });
const idSchema = z.string().min(1);
const countable = ["DRAFT", "ACTIVE"] as const;

function notFound(): never {
  throw m02Error("CLASS_NOT_FOUND", undefined, 404);
}
type LinkColumns = {
  meetingUrlCipher: Uint8Array | null;
  meetingUrlKeyVer: number | null;
  meetSpaceName?: string | null;
  meetOwnerEmail?: string | null;
};
function publicClass<T extends LinkColumns>(row: T) {
  const {
    meetingUrlCipher: _cipher,
    meetingUrlKeyVer: _version,
    meetSpaceName: _space,
    meetOwnerEmail: _owner,
    ...safe
  } = row;
  void _cipher;
  void _version;
  void _space;
  void _owner;
  return safe;
}
/** DTO giáo viên chủ workspace: link đầy đủ + nguồn link (ADR 0008), không có `meetSpaceName`. */
export function teacherClass<T extends LinkColumns>(row: T) {
  const {
    meetingUrlCipher,
    meetingUrlKeyVer: _version,
    meetSpaceName: _space,
    ...safe
  } = row;
  void _version;
  void _space;
  return {
    ...safe,
    meetingUrl: meetingUrlCipher ? decryptField(meetingUrlCipher) : null,
  };
}

/**
 * Nguồn link sau khi lưu form lớp: link giữ nguyên (so bản rõ) thì giữ nhãn
 * Google Meet; sửa tay hoặc xóa link thì về MANUAL (mục 5.3).
 */
function linkSource(
  nextUrl: string | null | undefined,
  current?: {
    meetingUrlCipher: Uint8Array | null;
    meetingProvider: "MANUAL" | "GOOGLE_MEET";
    meetSpaceName: string | null;
    meetOwnerEmail: string | null;
  },
) {
  if (
    current?.meetingProvider === "GOOGLE_MEET" &&
    nextUrl &&
    current.meetingUrlCipher &&
    decryptField(current.meetingUrlCipher) === nextUrl
  )
    return {
      meetingProvider: current.meetingProvider,
      meetSpaceName: current.meetSpaceName,
      meetOwnerEmail: current.meetOwnerEmail,
    };
  return {
    meetingProvider: "MANUAL" as const,
    meetSpaceName: null,
    meetOwnerEmail: null,
  };
}
async function emit(
  tx: Prisma.TransactionClient,
  actor: M02Actor,
  workspaceId: string,
  event: (typeof M02_EVENTS)[keyof typeof M02_EVENTS],
  row: {
    id: string;
    code: string;
    version: number;
    status: string;
    courseId?: string;
  },
) {
  await writeAudit(tx, {
    actorId: actor.id,
    action: event,
    targetType: "Classroom",
    targetId: row.id,
    workspaceId,
    after: {
      code: row.code,
      status: row.status,
      version: row.version,
      ...(row.courseId ? { courseId: row.courseId } : {}),
    },
    requestId: actor.requestId,
  });
  await writeOutbox(tx, {
    type: event,
    dedupeKey: `${event}:${row.id}:${row.version}`,
    payload: {
      workspaceId,
      classId: row.id,
      version: row.version,
      ...(row.courseId ? { courseId: row.courseId } : {}),
    },
  });
}
async function getClass(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  return (
    (await tx.classroom.findFirst({ where: { workspaceId, id: classId } })) ??
    notFound()
  );
}
async function activeCourse(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  courseId: string,
) {
  const course = await tx.course.findFirst({
    where: { workspaceId, id: courseId },
  });
  if (!course) notFound();
  if (course.status !== "ACTIVE") throw m02Error("COURSE_ARCHIVED");
  return course;
}
async function claimClassSlot(
  tx: Prisma.TransactionClient,
  workspaceId: string,
) {
  const limit = await tx.workspaceLimit.findUnique({ where: { workspaceId } });
  const result = await tx.workspaceUsage.updateMany({
    where: { workspaceId, classCount: { lt: limit?.classLimit ?? 50 } },
    data: { classCount: { increment: 1 } },
  });
  if (!result.count) throw m02Error("CLASS_LIMIT_REACHED");
}
function classData(
  input: z.infer<typeof classInputSchema> | z.infer<typeof classUpdateSchema>,
  code?: string,
  current?: Parameters<typeof linkSource>[1],
) {
  const encrypted = input.meetingUrl ? encryptField(input.meetingUrl) : null;
  return {
    ...linkSource(input.meetingUrl, current),
    name: input.name,
    normalizedName: normalizeName(input.name),
    searchText: toSearchText(input.name, code),
    description: input.description,
    mode: input.mode,
    location: input.location,
    meetingUrlCipher: encrypted?.cipher ?? null,
    meetingUrlKeyVer: encrypted?.keyVersion ?? null,
    expectedStart: input.expectedStart
      ? new Date(`${input.expectedStart}T00:00:00.000Z`)
      : null,
    expectedEnd: input.expectedEnd
      ? new Date(`${input.expectedEnd}T00:00:00.000Z`)
      : null,
    baseFee: BigInt(input.baseFee),
    feeUnit: input.feeUnit,
    feePolicy: input.feePolicy,
    timezone: input.timezone,
    plannedWeekdays: input.plannedWeekdays,
    plannedStartTime: input.plannedStartTime ?? null,
    plannedEndTime: input.plannedEndTime ?? null,
    plannedDayTimes: input.plannedDayTimes ?? Prisma.DbNull,
    plannedSessions: input.plannedSessions ?? null,
  };
}

export async function createClass(actor: M02Actor, rawInput: unknown) {
  const input = classInputSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      ({ tx, workspaceId }) =>
        withCapacityLock(tx, { workspaceId, classIds: [] }, async (lock) => {
          await activeCourse(tx, workspaceId, input.courseId);
          if (input.capacity > lock.workspace.studentsPerClass)
            throw m02Error("CAPACITY_ABOVE_LIMIT");
          await claimClassSlot(tx, workspaceId);
          const code = await nextCode(tx, workspaceId, "L");
          const row = await tx.classroom.create({
            data: {
              workspaceId,
              courseId: input.courseId,
              code,
              ...classData(input, code),
              capacity: input.capacity,
              createdById: actor.id,
            },
          });
          await emit(tx, actor, workspaceId, M02_EVENTS.classCreated, row);
          return teacherClass(row);
        }),
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function getClassDetail(actor: M02Actor, classId: string) {
  idSchema.parse(classId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await getClass(tx, workspaceId, classId);
      const course = await tx.course.findUnique({
        where: { id: row.courseId },
        select: { id: true, code: true, name: true },
      });
      const note = await tx.classPrivateNote.findFirst({
        where: { workspaceId, classId },
        select: { body: true, version: true },
      });
      return { ...teacherClass(row), course, note };
    },
  );
}

export async function listClasses(actor: M02Actor, rawInput: unknown) {
  const query =
    rawInput && typeof rawInput === "object"
      ? (rawInput as Record<string, unknown>)
      : {};
  const input = classListQuerySchema.parse({
    ...query,
    ...(typeof query.includeArchived === "string"
      ? { includeArchived: query.includeArchived === "true" }
      : {}),
  });
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const cursor = input.cursor
        ? (() => {
            try {
              return z
                .tuple([z.string().nullable(), z.string()])
                .parse(
                  JSON.parse(
                    Buffer.from(input.cursor!, "base64url").toString(),
                  ),
                );
            } catch {
              throw m02Error("INVALID_CURSOR", undefined, 400);
            }
          })()
        : null;
      const where: Prisma.ClassroomWhereInput = {
        workspaceId,
        ...(input.includeArchived ? {} : { status: { not: "ARCHIVED" } }),
        ...(input.status ? { status: input.status } : {}),
        ...(input.mode ? { mode: input.mode } : {}),
        ...(input.courseId ? { courseId: input.courseId } : {}),
        ...(input.q
          ? {
              OR: [
                { searchText: { contains: toSearchText(input.q) } },
                { course: { searchText: { contains: toSearchText(input.q) } } },
              ],
            }
          : {}),
        ...(input.from || input.to
          ? {
              expectedStart: {
                gte: input.from
                  ? new Date(`${input.from}T00:00:00.000Z`)
                  : undefined,
                lte: input.to
                  ? new Date(`${input.to}T00:00:00.000Z`)
                  : undefined,
              },
            }
          : {}),
      };
      if (input.admission) {
        const now = await dbNow(tx);
        const workspace = await tx.workspace.findUnique({
          where: { id: workspaceId },
          select: { status: true },
        });
        const live = {
          status: "ACTIVE" as const,
          admissionStatus: "OPEN" as const,
          OR: [{ admissionOpensAt: null }, { admissionOpensAt: { lte: now } }],
          AND: [
            {
              OR: [
                { admissionClosesAt: null },
                { admissionClosesAt: { gt: now } },
              ],
            },
          ],
        };
        if (input.admission === "NOT_OPEN") where.admissionStatus = "NOT_OPEN";
        else if (input.admission === "SCHEDULED")
          where.AND =
            workspace?.status === "ACTIVE"
              ? [
                  {
                    status: "ACTIVE",
                    admissionStatus: "OPEN",
                    admissionOpensAt: { gt: now },
                    OR: [
                      { admissionClosesAt: null },
                      { admissionClosesAt: { gt: now } },
                    ],
                  },
                ]
              : [{ id: "__none__" }];
        else if (input.admission === "OPEN")
          where.AND =
            workspace?.status === "ACTIVE" ? [live] : [{ id: "__none__" }];
        else
          where.AND =
            workspace?.status === "ACTIVE"
              ? [
                  {
                    OR: [
                      { admissionStatus: "CLOSED" },
                      { admissionStatus: "OPEN", status: { not: "ACTIVE" } },
                      {
                        admissionStatus: "OPEN",
                        status: "ACTIVE",
                        admissionClosesAt: { lte: now },
                      },
                    ],
                  },
                ]
              : [{ admissionStatus: { not: "NOT_OPEN" } }];
      }
      const sort = input.sort;
      const order = input.order;
      if (cursor) {
        const op = order === "desc" ? "lt" : "gt";
        if (
          sort !== "name" &&
          cursor[0] &&
          Number.isNaN(new Date(cursor[0]).getTime())
        )
          throw m02Error("INVALID_CURSOR", undefined, 400);
        let after: Prisma.ClassroomWhereInput;
        if (sort === "expectedStart") {
          const value = cursor[0] ? new Date(cursor[0]) : null;
          after =
            value === null
              ? order === "asc"
                ? { expectedStart: null, id: { gt: cursor[1] } }
                : {
                    OR: [
                      { expectedStart: null, id: { lt: cursor[1] } },
                      { expectedStart: { not: null } },
                    ],
                  }
              : {
                  OR: [
                    { expectedStart: { [op]: value } },
                    { expectedStart: value, id: { [op]: cursor[1] } },
                    ...(order === "asc" ? [{ expectedStart: null }] : []),
                  ],
                };
        } else {
          if (!cursor[0]) throw m02Error("INVALID_CURSOR", undefined, 400);
          const value = sort === "name" ? cursor[0] : new Date(cursor[0]);
          after = {
            OR: [
              { [sort]: { [op]: value } },
              { [sort]: value, id: { [op]: cursor[1] } },
            ],
          };
        }
        where.AND = [
          ...(Array.isArray(where.AND)
            ? where.AND
            : where.AND
              ? [where.AND]
              : []),
          after,
        ];
      }
      const rows = await tx.classroom.findMany({
        where,
        orderBy: [{ [sort]: order }, { id: order }],
        take: input.limit + 1,
        include: { course: { select: { id: true, code: true, name: true } } },
      });
      const items = rows.slice(0, input.limit).map((row) => ({
        ...publicClass(row),
        baseFee: row.baseFee.toString(),
      }));
      const last = rows[input.limit - 1];
      const nextCursor =
        rows.length > input.limit && last
          ? Buffer.from(
              JSON.stringify([
                last[sort] instanceof Date
                  ? last[sort]?.toISOString()
                  : last[sort],
                last.id,
              ]),
            ).toString("base64url")
          : null;
      return { items, nextCursor };
    },
  );
}

export async function updateClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classUpdateSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        const current = await getClass(tx, workspaceId, classId);
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "DRAFT" && current.status !== "ACTIVE")
          throw m02Error("CLASS_STATE_INVALID");
        const result = await tx.classroom.updateMany({
          where: { id: classId, workspaceId, version: current.version },
          data: {
            ...classData(input, current.code, current),
            version: { increment: 1 },
          },
        });
        if (!result.count) throw m02Error("CLASS_STATE_INVALID");
        const row = await getClass(tx, workspaceId, classId);
        await emit(tx, actor, workspaceId, M02_EVENTS.classUpdated, row);
        return teacherClass(row);
      },
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function activateClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [classId] }, async (lock) => {
      const current = await getClass(tx, workspaceId, classId);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "DRAFT") throw m02Error("CLASS_STATE_INVALID");
      await activeCourse(tx, workspaceId, current.courseId);
      if (current.capacity > lock.workspace.studentsPerClass)
        throw m02Error("CAPACITY_ABOVE_LIMIT");
      const row = await tx.classroom.update({
        where: { id: classId },
        data: { status: "ACTIVE", version: { increment: 1 } },
      });
      await emit(tx, actor, workspaceId, M02_EVENTS.classActivated, row);
      return teacherClass(row);
    }),
  );
}

export async function changeClassCapacity(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classCapacitySchema.parse(rawInput);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [classId] }, async (lock) => {
      const current = await getClass(tx, workspaceId, classId);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (!countable.includes(current.status as (typeof countable)[number]))
        throw m02Error("CLASS_STATE_INVALID");
      if (input.capacity > lock.workspace.studentsPerClass)
        throw m02Error("CAPACITY_ABOVE_LIMIT");
      const occupancy = (
        await classOccupancy(tx, workspaceId, [classId], lock.now)
      ).get(classId);
      const occupied =
        (occupancy?.active ?? 0) +
        (occupancy?.pausedKeepingSeat ?? 0) +
        (occupancy?.liveHolds ?? 0);
      if (input.capacity < occupied)
        throw m02Error("CAPACITY_BELOW_OCCUPIED", { occupied });
      const row = await tx.classroom.update({
        where: { id: classId },
        data: { capacity: input.capacity, version: { increment: 1 } },
      });
      await emit(tx, actor, workspaceId, M02_EVENTS.classCapacityChanged, row);
      return teacherClass(row);
    }),
  );
}

export async function changeClassCourse(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classChangeCourseSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        const current = await getClass(tx, workspaceId, classId);
        assertExpectedVersion(current.version, input.expectedVersion);
        if (current.status !== "DRAFT") throw m02Error("CLASS_STATE_INVALID");
        const [applications, invitations, memberships] = await Promise.all([
          tx.application.count({ where: { workspaceId, classId } }),
          tx.invitation.count({ where: { workspaceId, classId } }),
          tx.membership.count({ where: { workspaceId, classId } }),
        ]);
        if (applications + invitations + memberships)
          throw m02Error("CLASS_HAS_BUSINESS_DATA");
        await activeCourse(tx, workspaceId, input.courseId);
        const row = await tx.classroom.update({
          where: { id: classId },
          data: {
            courseId: input.courseId,
            version: { increment: 1 },
          },
        });
        await emit(tx, actor, workspaceId, M02_EVENTS.classCourseChanged, row);
        return teacherClass(row);
      },
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function cloneClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = commandSchema.parse(rawInput);
  try {
    return await teacherTransaction(
      actor,
      { write: true },
      ({ tx, workspaceId }) =>
        withCapacityLock(tx, { workspaceId, classIds: [] }, async (lock) => {
          const current = await getClass(tx, workspaceId, classId);
          assertExpectedVersion(current.version, input.expectedVersion);
          await activeCourse(tx, workspaceId, current.courseId);
          if (current.capacity > lock.workspace.studentsPerClass)
            throw m02Error("CAPACITY_ABOVE_LIMIT");
          await claimClassSlot(tx, workspaceId);
          const code = await nextCode(tx, workspaceId, "L");
          let copyNumber = 1;
          let name = "";
          for (;;) {
            const suffix =
              copyNumber === 1 ? " (bản sao)" : ` (bản sao ${copyNumber})`;
            name = `${current.name.slice(0, 150 - suffix.length)}${suffix}`;
            const taken = await tx.classroom.findFirst({
              where: {
                workspaceId,
                courseId: current.courseId,
                normalizedName: normalizeName(name),
                status: { in: ["DRAFT", "ACTIVE"] },
              },
              select: { id: true },
            });
            if (!taken) break;
            copyNumber += 1;
          }
          const row = await tx.classroom.create({
            data: {
              workspaceId,
              courseId: current.courseId,
              code,
              name,
              normalizedName: normalizeName(name),
              searchText: toSearchText(name, code),
              description: current.description,
              capacity: current.capacity,
              mode: current.mode,
              location: current.location,
              expectedStart: current.expectedStart,
              expectedEnd: current.expectedEnd,
              baseFee: current.baseFee,
              feeUnit: current.feeUnit,
              feePolicy: current.feePolicy ?? undefined,
              timezone: current.timezone,
              plannedWeekdays: current.plannedWeekdays,
              plannedStartTime: current.plannedStartTime,
              plannedDayTimes: current.plannedDayTimes ?? Prisma.DbNull,
              plannedEndTime: current.plannedEndTime,
              plannedSessions: current.plannedSessions,
              createdById: actor.id,
            },
          });
          await emit(tx, actor, workspaceId, M02_EVENTS.classCloned, row);
          return teacherClass(row);
        }),
    );
  } catch (error) {
    throw mapM02UniqueViolation(error) ?? error;
  }
}

export async function deleteDraftClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = commandSchema.parse(rawInput);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    withCapacityLock(tx, { workspaceId, classIds: [classId] }, async () => {
      const current = await getClass(tx, workspaceId, classId);
      assertExpectedVersion(current.version, input.expectedVersion);
      if (current.status !== "DRAFT" || current.imageAssetId)
        throw m02Error("CLASS_HAS_BUSINESS_DATA");
      const counts = await Promise.all([
        tx.admissionFormVersion.count({ where: { workspaceId, classId } }),
        tx.application.count({ where: { workspaceId, classId } }),
        tx.invitation.count({ where: { workspaceId, classId } }),
        tx.membership.count({ where: { workspaceId, classId } }),
      ]);
      if (counts.some(Boolean)) throw m02Error("CLASS_HAS_BUSINESS_DATA");
      await tx.classPrivateNote.deleteMany({ where: { workspaceId, classId } });
      await tx.classroom.delete({ where: { id: classId } });
      await tx.workspaceUsage.update({
        where: { workspaceId },
        data: { classCount: { decrement: 1 } },
      });
      await emit(tx, actor, workspaceId, M02_EVENTS.classDeleted, {
        ...current,
        version: current.version + 1,
      });
      return { id: classId };
    }),
  );
}

export async function saveClassNote(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  idSchema.parse(classId);
  const input = classNoteSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await getClass(tx, workspaceId, classId);
      const note = await tx.classPrivateNote.findFirst({
        where: { workspaceId, classId },
      });
      assertExpectedVersion(note?.version ?? 0, input.expectedVersion);
      const saved = await tx.classPrivateNote.upsert({
        where: { classId },
        create: {
          classId,
          workspaceId,
          body: input.body,
          updatedById: actor.id,
        },
        update: {
          body: input.body,
          updatedById: actor.id,
          version: { increment: 1 },
        },
      });
      const row = await tx.classroom.update({
        where: { id: classId },
        data: { version: { increment: 1 } },
      });
      await emit(tx, actor, workspaceId, M02_EVENTS.classUpdated, row);
      return { body: saved.body, version: saved.version };
    },
  );
}
