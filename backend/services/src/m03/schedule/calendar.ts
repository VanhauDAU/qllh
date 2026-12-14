/**
 * Lịch dạy của giáo viên (SCHEDULE-053): mọi buổi của workspace trong khoảng,
 * kèm lớp và ngày nghỉ trong khoảng (chỉ hiển thị — Q08); link đầy đủ cho
 * chủ workspace (Q13).
 */
import { lessonListQuerySchema } from "@qllh/domain";
import { dbNow, teacherTransaction, type M02Actor } from "../../m02/shared";
import { listHolidaysBetween, localDateSpan, teacherLesson } from "./common";

export async function listLessons(actor: M02Actor, rawQuery: unknown) {
  const query = lessonListQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const span = localDateSpan(new Date(query.from), new Date(query.to));
      const [rows, classes, overdue, holidays] = await Promise.all([
        tx.lesson.findMany({
          where: {
            workspaceId,
            hiddenFromSchedule: false,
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
        listHolidaysBetween(tx, workspaceId, span.from, span.to),
      ]);
      const byId = new Map(classes.map((item) => [item.id, item]));
      return {
        now,
        classes,
        overdue,
        holidays,
        lessons: rows.map((row) => ({
          ...teacherLesson(row),
          classCode: byId.get(row.classId)?.code ?? null,
          className: byId.get(row.classId)?.name ?? null,
        })),
      };
    },
  );
}
