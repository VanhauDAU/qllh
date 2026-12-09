import { z } from "zod";
import { writeAudit } from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import {
  loadMembershipChanges,
  rosterEligibility,
} from "../shared/eligibility";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";
import { readM03Settings } from "../shared/settings";

const classIdSchema = z.string().min(1);
export type AttendanceMark =
  "PRESENT" | "LATE" | "EXCUSED_ABSENCE" | "UNEXCUSED_ABSENCE";
export function attendanceRate(marks: readonly AttendanceMark[]) {
  if (!marks.length) return null;
  const attended = marks.filter((s) => s === "PRESENT" || s === "LATE").length;
  return Math.round((attended * 10000) / marks.length) / 100;
}
export function attendanceCsvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@\t\r]/u.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function attendanceMatrix(actor: M02Actor, rawClassId: unknown) {
  const classId = classIdSchema.parse(rawClassId);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await tx.classroom.findFirst({
        where: { id: classId, workspaceId },
        select: { id: true, name: true, code: true, status: true },
      });
      if (!classroom) throw m03Error("LESSON_NOT_FOUND");
      const lessons = await tx.lesson.findMany({
        where: {
          workspaceId,
          classId,
          status: { in: ["SCHEDULED", "COMPLETED", "CANCELLED"] },
        },
        select: {
          id: true,
          code: true,
          startsAt: true,
          status: true,
          attendanceVersion: true,
        },
        orderBy: { startsAt: "asc" },
      });
      const members = await tx.membership.findMany({
        where: { workspaceId, classId },
        select: {
          id: true,
          student: {
            select: { id: true, code: true, user: { select: { name: true } } },
          },
        },
        orderBy: { joinedAt: "asc" },
      });
      const changes = await loadMembershipChanges(
        tx,
        members.map((m) => m.id),
      );
      const saved = await tx.attendanceRoster.findMany({
        where: { workspaceId, lessonId: { in: lessons.map((l) => l.id) } },
        include: { attendance: true },
      });
      const markByPair = new Map(
        saved.map((r) => [`${r.lessonId}:${r.membershipId}`, r]),
      );
      const now = await dbNow(tx);
      const settings = await readM03Settings(tx, [
        "attendance.warn_rate_percent",
        "attendance.warn_min_recorded",
        "attendance.warn_consecutive_unexcused",
      ]);
      const rows = members.map((member) => {
        const cells = lessons.map((lesson) => {
          const eligibility = rosterEligibility(
            changes.get(member.id) ?? [],
            lesson.startsAt,
          );
          const savedMark = markByPair.get(`${lesson.id}:${member.id}`);
          const eligible = savedMark?.exceptionReason
            ? true
            : eligibility.eligible;
          const status =
            lesson.status === "CANCELLED" ||
            !eligible ||
            savedMark?.attendance?.voidedAt
              ? null
              : (savedMark?.attendance?.status ?? null);
          return {
            lessonId: lesson.id,
            eligible,
            status,
            ineligibleReason: eligible ? null : eligibility.ineligibleReason,
            attendanceId: savedMark?.attendance?.id ?? null,
            studentNote: status
              ? (savedMark?.attendance?.studentNote ?? null)
              : null,
            pending:
              eligible &&
              lesson.status !== "CANCELLED" &&
              lesson.startsAt <= now &&
              !status,
          };
        });
        const marks = cells.flatMap((c) => (c.status ? [c.status] : []));
        const rate = attendanceRate(marks);
        let unexcusedRun = 0,
          maxRun = 0;
        for (const c of cells) {
          if (c.status === "UNEXCUSED_ABSENCE")
            maxRun = Math.max(maxRun, ++unexcusedRun);
          else if (c.status) unexcusedRun = 0;
        }
        return {
          membershipId: member.id,
          studentId: member.student.id,
          studentCode: member.student.code,
          studentName: member.student.user?.name ?? member.student.code,
          cells,
          rate,
          recorded: marks.length,
          pending: cells.filter((c) => c.pending).length,
          warning:
            (marks.length >= settings["attendance.warn_min_recorded"] &&
              rate !== null &&
              rate < settings["attendance.warn_rate_percent"]) ||
            maxRun >= settings["attendance.warn_consecutive_unexcused"],
        };
      });
      const allMarks = rows.flatMap((r) =>
        r.cells.flatMap((c) => (c.status ? [c.status] : [])),
      );
      const counts = {
        present: allMarks.filter((s) => s === "PRESENT").length,
        late: allMarks.filter((s) => s === "LATE").length,
        excused: allMarks.filter((s) => s === "EXCUSED_ABSENCE").length,
        unexcused: allMarks.filter((s) => s === "UNEXCUSED_ABSENCE").length,
        pending: rows.reduce((sum, r) => sum + r.pending, 0),
        paused: rows.reduce(
          (sum, r) =>
            sum +
            r.cells.filter((c) => c.ineligibleReason === "PAUSED_AT_START")
              .length,
          0,
        ),
        cancelled: lessons.filter((l) => l.status === "CANCELLED").length,
      };
      return {
        classroom,
        lessons,
        rows,
        counts,
        rate: attendanceRate(allMarks),
      };
    },
  );
}

export async function attendanceCsv(actor: M02Actor, classId: string) {
  const data = await attendanceMatrix(actor, classId);
  await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.attendanceExported,
        targetType: "Classroom",
        targetId: classId,
        workspaceId,
        after: { classId },
        requestId: actor.requestId,
      });
    },
  );
  const lines = [
    [
      "Mã học viên",
      "Học viên",
      ...data.lessons.map((l) => l.code),
      "Chuyên cần",
    ],
    ...data.rows.map((r) => [
      r.studentCode,
      r.studentName,
      ...r.cells.map((c) => c.status ?? (c.pending ? "Chưa điểm danh" : "")),
      r.rate === null ? "" : `${r.rate.toFixed(2)}%`,
    ]),
  ];
  return (
    "\uFEFF" +
    lines.map((row) => row.map(attendanceCsvCell).join(",")).join("\r\n") +
    "\r\n"
  );
}

export async function attendanceTasks(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const [lessons, absences, disputes] = await Promise.all([
        tx.lesson.findMany({
          where: {
            workspaceId,
            status: { in: ["SCHEDULED", "COMPLETED"] },
            startsAt: { lte: now },
            attendanceVersion: 0,
          },
          select: {
            id: true,
            code: true,
            startsAt: true,
            classId: true,
            classroom: {
              select: {
                name: true,
                code: true,
                courseId: true,
                course: { select: { name: true } },
              },
            },
          },
          orderBy: { startsAt: "desc" },
          take: 100,
        }),
        tx.absenceRequest.count({ where: { workspaceId, status: "PENDING" } }),
        tx.attendanceDispute.count({ where: { workspaceId, status: "OPEN" } }),
      ]);
      return { lessons, pendingAbsences: absences, openDisputes: disputes };
    },
  );
}

export async function studentAttendanceForTeacher(
  actor: M02Actor,
  studentId: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const memberships = await tx.membership.findMany({
        where: { workspaceId, studentId },
        select: { id: true, classroom: { select: { name: true } } },
      });
      const ids = memberships.map((m) => m.id);
      const rows = await tx.attendance.findMany({
        where: {
          workspaceId,
          roster: { membershipId: { in: ids } },
          voidedAt: null,
        },
        include: {
          roster: {
            include: {
              lesson: { select: { code: true, startsAt: true, status: true } },
            },
          },
        },
        orderBy: { recordedAt: "desc" },
      });
      return rows.map((r) => ({
        id: r.id,
        status: r.status,
        recordedAt: r.recordedAt,
        lessonCode: r.roster.lesson.code,
        startsAt: r.roster.lesson.startsAt,
        lessonStatus: r.roster.lesson.status,
        className:
          memberships.find((m) => m.id === r.roster.membershipId)?.classroom
            .name ?? "",
      }));
    },
  );
}
