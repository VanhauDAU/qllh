/**
 * Lịch dạy của giáo viên (SCHEDULE-053): mọi buổi của workspace trong khoảng,
 * kèm lớp; link đầy đủ cho chủ workspace (Q13).
 */
import { lessonListQuerySchema } from "@qllh/domain";
import { dbNow, teacherTransaction, type M02Actor } from "../../m02/shared";
import { teacherLesson } from "./common";

export async function listLessons(actor: M02Actor, rawQuery: unknown) {
  const query = lessonListQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const [rows, classes, overdue] = await Promise.all([
        tx.lesson.findMany({
          where: {
            workspaceId,
            startsAt: { gte: new Date(query.from), lt: new Date(query.to) },
            ...(query.classId ? { classId: query.classId } : {}),
            ...(query.status ? { status: query.status } : {}),
          },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          take: 2000,
        }),
        tx.classroom.findMany({
          where: {
            workspaceId,
            status: { in: ["DRAFT", "ACTIVE", "COMPLETED"] },
          },
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            timezone: true,
            course: { select: { id: true, name: true } },
          },
          orderBy: { code: "asc" },
        }),
        tx.lesson.count({
          where: {
            workspaceId,
            status: "SCHEDULED",
            endsAt: { lte: now },
          },
        }),
      ]);
      const byId = new Map(classes.map((item) => [item.id, item]));
      return {
        now,
        classes,
        overdue,
        lessons: rows.map((row) => ({
          ...teacherLesson(row),
          classCode: byId.get(row.classId)?.code ?? null,
          className: byId.get(row.classId)?.name ?? null,
        })),
      };
    },
  );
}
