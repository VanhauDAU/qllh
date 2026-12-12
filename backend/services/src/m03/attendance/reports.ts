import { z } from "zod";
import { writeAudit } from "../../m01/shared";
import { dbNow } from "../../m02/shared/coordinator";
import {
  teacherTransaction,
  type M02Actor,
  type TeacherScope,
} from "../../m02/shared/context";
import {
  loadMembershipChanges,
  rosterEligibility,
} from "../shared/eligibility";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";
import { readM03Setting, readM03Settings } from "../shared/settings";

const classIdSchema = z.string().min(1);
export type AttendanceMark =
  "PRESENT" | "LATE" | "EXCUSED_ABSENCE" | "UNEXCUSED_ABSENCE";
export function attendanceRate(marks: readonly AttendanceMark[]) {
  if (!marks.length) return null;
  const attended = marks.filter((s) => s === "PRESENT" || s === "LATE").length;
  return Math.round((attended * 10000) / marks.length) / 100;
}
export type AttendanceWarnSettings = {
  "attendance.warn_rate_percent": number;
  "attendance.warn_min_recorded": number;
  "attendance.warn_consecutive_unexcused": number;
};
/**
 * Cảnh báo chuyên cần (ATTENDANCE-050, mục 8.10): `marks` là các kết quả hợp
 * lệ theo thứ tự `startsAt`. Tỷ lệ dưới ngưỡng khi đã đủ số buổi tối thiểu,
 * hoặc có chuỗi vắng không phép liên tiếp đạt ngưỡng.
 */
export function attendanceWarning(
  marks: readonly AttendanceMark[],
  settings: AttendanceWarnSettings,
) {
  let run = 0,
    maxRun = 0;
  for (const mark of marks) {
    if (mark === "UNEXCUSED_ABSENCE") maxRun = Math.max(maxRun, ++run);
    else run = 0;
  }
  const rate = attendanceRate(marks);
  return (
    (marks.length >= settings["attendance.warn_min_recorded"] &&
      rate !== null &&
      rate < settings["attendance.warn_rate_percent"]) ||
    maxRun >= settings["attendance.warn_consecutive_unexcused"]
  );
}
export function attendanceCsvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[\s]*[=+\-@\t\r]/u.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** Chung cả bảng lớp và màn buổi: giữ quy tắc roster, nháp và báo vắng tại đây. */
async function readAttendanceGrid(
  { tx, workspaceId }: TeacherScope,
  classId: string,
  lessonId?: string,
) {
  const classroom = await tx.classroom.findFirst({
    where: { id: classId, workspaceId },
    select: { id: true, name: true, code: true, status: true },
  });
  if (!classroom) throw m03Error("LESSON_NOT_FOUND");
  const found = await tx.lesson.findMany({
    where: {
      workspaceId,
      classId,
      id: lessonId,
      status: lessonId
        ? undefined
        : { in: ["SCHEDULED", "COMPLETED", "CANCELLED"] },
    },
    select: {
      id: true,
      code: true,
      title: true,
      startsAt: true,
      endsAt: true,
      status: true,
      attendanceVersion: true,
    },
    orderBy: { startsAt: "asc" },
  });
  if (lessonId && !found.length) throw m03Error("LESSON_NOT_FOUND");
  const lessons = found.filter((lesson) => lesson.status !== "DRAFT");
  const now = await dbNow(tx);
  if (lessonId && !lessons.length)
    return { classroom, now, lessons: [], rows: [] };
  const lessonIds = lessons.map((l) => l.id);
  // Bảng nhập trực tiếp (ADR 0013): nháp đang dở và đơn báo vắng của từng buổi.
  const [drafts, absences] = await Promise.all([
    tx.attendanceDraft.findMany({
      where: { workspaceId, lessonId: { in: lessonIds } },
      select: {
        lessonId: true,
        payload: true,
        basedOnVersion: true,
        version: true,
      },
    }),
    tx.absenceRequest.findMany({
      where: {
        workspaceId,
        lessonId: { in: lessonIds },
        status: { in: ["PENDING", "APPROVED"] },
      },
      select: {
        lessonId: true,
        membershipId: true,
        status: true,
        needsReconfirm: true,
      },
    }),
  ]);
  const draftByLesson = new Map(drafts.map((d) => [d.lessonId, d]));
  const absenceByPair = new Map(
    absences.map((a) => [`${a.lessonId}:${a.membershipId}`, a]),
  );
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
    where: { workspaceId, lessonId: { in: lessonIds } },
    include: { attendance: true },
  });
  const markByPair = new Map(
    saved.map((r) => [`${r.lessonId}:${r.membershipId}`, r]),
  );
  const editWindowMs =
    (await readM03Setting(tx, "attendance.edit_window_days")) * 86400000;
  const rows = members.map((member) => {
    const cells = lessons.map((lesson) => {
      const eligibility = rosterEligibility(
        changes.get(member.id) ?? [],
        lesson.startsAt,
      );
      const savedMark = markByPair.get(`${lesson.id}:${member.id}`);
      const eligible = savedMark?.exceptionReason ? true : eligibility.eligible;
      const status =
        lesson.status === "CANCELLED" ||
        !eligible ||
        savedMark?.attendance?.voidedAt
          ? null
          : (savedMark?.attendance?.status ?? null);
      const result = status ? savedMark?.attendance : null;
      const absence = absenceByPair.get(`${lesson.id}:${member.id}`);
      return {
        lessonId: lesson.id,
        eligible,
        status,
        ineligibleReason: eligible ? null : eligibility.ineligibleReason,
        attendanceId: result?.id ?? null,
        studentNote: result?.studentNote ?? null,
        lateMinutes: result?.lateMinutes ?? null,
        earlyLeaveMinutes: result?.earlyLeaveMinutes ?? null,
        /** Quá hạn sửa thường: sửa phải xác nhận "sửa lịch sử". */
        historical: result
          ? now.getTime() - result.firstRecordedAt.getTime() > editWindowMs
          : false,
        absence:
          eligible && absence
            ? {
                status: absence.status,
                needsReconfirm: absence.needsReconfirm,
              }
            : null,
        pending:
          eligible &&
          lesson.status !== "CANCELLED" &&
          lesson.startsAt <= now &&
          !status,
      };
    });
    return {
      membershipId: member.id,
      studentId: member.student.id,
      studentCode: member.student.code,
      studentName: member.student.user?.name ?? member.student.code,
      cells,
    };
  });
  const pendingByLesson = new Map<string, number>();
  for (const absence of absences) {
    if (absence.status === "PENDING")
      pendingByLesson.set(
        absence.lessonId,
        (pendingByLesson.get(absence.lessonId) ?? 0) + 1,
      );
  }
  return {
    classroom,
    now,
    lessons: lessons.map((lesson) => {
      const draft = draftByLesson.get(lesson.id);
      return {
        ...lesson,
        state:
          lesson.status === "CANCELLED"
            ? ("cancelled" as const)
            : lesson.startsAt > now
              ? ("upcoming" as const)
              : ("open" as const),
        pendingAbsences: pendingByLesson.get(lesson.id) ?? 0,
        draft: draft
          ? {
              payload: draft.payload,
              basedOnVersion: draft.basedOnVersion,
              version: draft.version,
            }
          : null,
      };
    }),
    rows,
  };
}

/** Một cột cùng kiểu lưới để dùng lại bộ xử lý điểm danh và nhận xét. */
export async function attendanceLessonColumn(
  actor: M02Actor,
  rawClassId: unknown,
  rawLessonId: unknown,
) {
  const classId = classIdSchema.parse(rawClassId);
  const lessonId = z.string().min(1).max(40).parse(rawLessonId);
  return teacherTransaction(actor, { write: false }, (scope) =>
    readAttendanceGrid(scope, classId, lessonId),
  );
}

export async function attendanceMatrix(actor: M02Actor, rawClassId: unknown) {
  const classId = classIdSchema.parse(rawClassId);
  return teacherTransaction(actor, { write: false }, async (scope) => {
    const grid = await readAttendanceGrid(scope, classId);
    const { tx } = scope;
    const settings = await readM03Settings(tx, [
      "attendance.warn_rate_percent",
      "attendance.warn_min_recorded",
      "attendance.warn_consecutive_unexcused",
    ]);
    const rows = grid.rows.map((student) => {
      const cells = student.cells;
      const marks = cells.flatMap((c) => (c.status ? [c.status] : []));
      const rate = attendanceRate(marks);
      let streak = 0;
      for (let i = marks.length - 1; i >= 0; i--) {
        if (marks[i] !== "PRESENT" && marks[i] !== "LATE") break;
        streak++;
      }
      return {
        ...student,
        rate,
        streak,
        recorded: marks.length,
        pending: cells.filter((c) => c.pending).length,
        warning: attendanceWarning(marks, settings),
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
      cancelled: grid.lessons.filter((l) => l.status === "CANCELLED").length,
    };
    return { ...grid, rows, counts, rate: attendanceRate(allMarks) };
  });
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

/** Số ngày gần đây vẫn hiện buổi đã điểm danh để giáo viên mở lại và cập nhật. */
const TASK_RECENT_DAYS = 30;

/**
 * Danh sách buổi cho trang Điểm danh của giáo viên: mọi buổi đã bắt đầu mà
 * chưa điểm danh, cộng các buổi đã điểm danh trong 30 ngày gần đây (để cập
 * nhật trong/sau giờ học). Kèm số có mặt/tổng của lần lưu hiện hành.
 */
export async function attendanceTasks(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const recent = new Date(now);
      recent.setUTCDate(recent.getUTCDate() - TASK_RECENT_DAYS);
      const [lessons, pendingLessons, absences, disputes] = await Promise.all([
        tx.lesson.findMany({
          where: {
            workspaceId,
            status: { in: ["SCHEDULED", "COMPLETED"] },
            startsAt: { lte: now },
            // Lớp lưu trữ không còn điểm danh được (`saveLessonAttendance`).
            classroom: { status: { in: ["ACTIVE", "COMPLETED"] } },
            OR: [{ attendanceVersion: 0 }, { startsAt: { gte: recent } }],
          },
          select: {
            id: true,
            code: true,
            startsAt: true,
            endsAt: true,
            timezone: true,
            attendanceVersion: true,
            classId: true,
            title: true,
            mode: true,
            location: true,
            kind: true,
            classroom: {
              select: {
                name: true,
                code: true,
                courseId: true,
                course: { select: { name: true } },
                _count: {
                  select: { memberships: { where: { status: "ACTIVE" } } },
                },
              },
            },
          },
          orderBy: { startsAt: "desc" },
          take: 200,
        }),
        tx.lesson.count({
          where: {
            workspaceId,
            status: { in: ["SCHEDULED", "COMPLETED"] },
            startsAt: { lte: now },
            attendanceVersion: 0,
            classroom: { status: { in: ["ACTIVE", "COMPLETED"] } },
          },
        }),
        tx.absenceRequest.count({ where: { workspaceId, status: "PENDING" } }),
        tx.attendanceDispute.count({ where: { workspaceId, status: "OPEN" } }),
      ]);
      const recorded = lessons
        .filter((l) => l.attendanceVersion > 0)
        .map((l) => l.id);
      const marks = recorded.length
        ? await tx.attendance.findMany({
            where: {
              workspaceId,
              voidedAt: null,
              roster: { lessonId: { in: recorded } },
            },
            select: { status: true, roster: { select: { lessonId: true } } },
          })
        : [];
      // `present` = có mặt + đi muộn (đã tham gia); kèm chi tiết từng trạng thái.
      const tally = new Map<
        string,
        {
          present: number;
          total: number;
          late: number;
          excused: number;
          unexcused: number;
        }
      >();
      for (const m of marks) {
        const row = tally.get(m.roster.lessonId) ?? {
          present: 0,
          total: 0,
          late: 0,
          excused: 0,
          unexcused: 0,
        };
        row.total += 1;
        if (m.status === "PRESENT" || m.status === "LATE") row.present += 1;
        if (m.status === "LATE") row.late += 1;
        if (m.status === "EXCUSED_ABSENCE") row.excused += 1;
        if (m.status === "UNEXCUSED_ABSENCE") row.unexcused += 1;
        tally.set(m.roster.lessonId, row);
      }
      return {
        now,
        lessons: lessons.map(
          ({ classroom: { _count, ...classroom }, ...l }) => ({
            ...l,
            classroom,
            activeStudents: _count.memberships,
            summary: tally.get(l.id) ?? null,
          }),
        ),
        pendingLessons,
        pendingAbsences: absences,
        openDisputes: disputes,
      };
    },
  );
}

/** Cửa sổ nhìn trước để trình duyệt hẹn giờ bật nhắc điểm danh đúng lúc vào học. */
const ALERT_LOOKAHEAD_HOURS = 12;

/**
 * Buổi cần nhắc điểm danh ngay khi vào học: đã công bố, chưa điểm danh, chưa
 * kết thúc và bắt đầu trong 12 giờ tới. Trình duyệt hẹn giờ theo `startsAt`
 * (bù lệch đồng hồ bằng `now`) để hiện hộp nhắc kèm âm báo trong cổng giáo viên.
 */
export async function attendanceAlerts(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const until = new Date(now.getTime() + ALERT_LOOKAHEAD_HOURS * 3600_000);
      const lessons = await tx.lesson.findMany({
        where: {
          workspaceId,
          status: "SCHEDULED",
          attendanceVersion: 0,
          startsAt: { lte: until },
          endsAt: { gt: now },
          classroom: { status: "ACTIVE" },
        },
        select: {
          id: true,
          classId: true,
          code: true,
          title: true,
          startsAt: true,
          endsAt: true,
          timezone: true,
          classroom: {
            select: { name: true, course: { select: { name: true } } },
          },
        },
        orderBy: { startsAt: "asc" },
        take: 50,
      });
      return { now, lessons };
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
