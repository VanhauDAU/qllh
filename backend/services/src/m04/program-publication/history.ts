/**
 * Lịch sử công bố cho giáo viên (thiết kế 6.8), đọc từ `AuditEvent` — bảng này
 * không có job xóa theo thời hạn. Chỉ trả các trường cho phép trong metadata,
 * không trả nguyên `after`. Nội dung một bản chỉ tải khi giáo viên chọn bản đó.
 */
import {
  DomainError,
  PROGRAM_PUBLICATION_LIMITS,
  programHistoryQuerySchema,
} from "@qllh/domain";
import { z } from "zod";
import type { M02Actor } from "../../m02/shared";
import { m04Error, teacherTransaction } from "../shared";
import { publicContentSelect } from "./content";
import type { Tx } from "./store";

const idSchema = z.string().min(1).max(40);

const metaSchema = z
  .object({
    revisionNo: z.number().int().nullish(),
    revisionId: z.string().nullish(),
    mode: z.string().nullish(),
    offsetMinutes: z.number().int().nullish(),
    dueAt: z.string().nullish(),
    reasonCode: z.string().nullish(),
  })
  .strip();

async function eventPage(
  tx: Tx,
  input: {
    workspaceId: string;
    targetType: string;
    targetId: string;
    prefix: string;
    cursor?: string;
  },
) {
  const size = PROGRAM_PUBLICATION_LIMITS.historyPageSize;
  const where = {
    workspaceId: input.workspaceId,
    targetType: input.targetType,
    targetId: input.targetId,
    action: { startsWith: input.prefix },
  };
  // Con trỏ phải thuộc đúng đối tượng này, nếu không thì coi như hết trang.
  if (
    input.cursor &&
    !(await tx.auditEvent.findFirst({
      where: { ...where, id: input.cursor },
      select: { id: true },
    }))
  )
    return { items: [], nextCursor: null };
  const rows = await tx.auditEvent.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: size + 1,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      action: true,
      after: true,
      actorId: true,
      createdAt: true,
      actor: { select: { name: true } },
    },
  });
  return {
    items: rows.slice(0, size).map((row) => {
      const meta = metaSchema.safeParse(row.after ?? {});
      const data = meta.success ? meta.data : {};
      return {
        id: row.id,
        event: row.action.slice(input.prefix.length),
        at: row.createdAt,
        /** null = hệ thống. */
        actorName: row.actorId ? (row.actor?.name ?? null) : null,
        system: row.actorId === null,
        revisionNo: data.revisionNo ?? null,
        revisionId: data.revisionId ?? null,
        mode: data.mode ?? null,
        offsetMinutes: data.offsetMinutes ?? null,
        dueAt: data.dueAt ?? null,
        reasonCode: data.reasonCode ?? null,
      };
    }),
    nextCursor: rows.length > size ? rows[size - 1]!.id : null,
  };
}

export async function getLessonPublicationHistory(
  actor: M02Actor,
  lessonId: string,
  rawQuery: unknown = {},
) {
  const id = idSchema.parse(lessonId);
  const query = programHistoryQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await tx.lesson.findFirst({
        where: { workspaceId, id },
        select: { id: true },
      });
      if (!lesson) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
      if (query.revisionId) {
        const revision = await tx.lessonPlanPublicRevision.findFirst({
          where: { workspaceId, lessonId: id, id: query.revisionId },
          select: {
            id: true,
            revisionNo: true,
            origin: true,
            createdAt: true,
            ...publicContentSelect,
          },
        });
        if (!revision) throw m04Error("VERSION_NOT_FOUND");
        const {
          id: revisionId,
          revisionNo,
          origin,
          createdAt,
          ...content
        } = revision;
        return {
          items: [],
          nextCursor: null,
          revision: { id: revisionId, revisionNo, origin, createdAt, content },
        };
      }
      const page = await eventPage(tx, {
        workspaceId,
        targetType: "LessonPlanPublication",
        targetId: id,
        prefix: "m04.program.publication.",
        cursor: query.cursor,
      });
      return { ...page, revision: null };
    },
  );
}

export async function getSyllabusPublicationHistory(
  actor: M02Actor,
  classId: string,
  rawQuery: unknown = {},
) {
  const id = idSchema.parse(classId);
  const query = programHistoryQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const klass = await tx.classroom.findFirst({
        where: { workspaceId, id },
        select: { id: true },
      });
      if (!klass) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
      if (query.revisionId) {
        const revision = await tx.classSyllabusPublicRevision.findFirst({
          where: { workspaceId, classId: id, id: query.revisionId },
          select: {
            id: true,
            revisionNo: true,
            origin: true,
            createdAt: true,
            overview: true,
          },
        });
        if (!revision) throw m04Error("VERSION_NOT_FOUND");
        return { items: [], nextCursor: null, revision };
      }
      const page = await eventPage(tx, {
        workspaceId,
        targetType: "ClassSyllabusPublication",
        targetId: id,
        prefix: "m04.program.syllabus.",
        cursor: query.cursor,
      });
      return { ...page, revision: null };
    },
  );
}
