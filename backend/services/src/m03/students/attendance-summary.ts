import type { Prisma } from "@qllh/database";
import {
  attendanceRate,
  attendanceWarning,
  type AttendanceMark,
} from "../attendance/reports";
import {
  rosterEligibility,
  type MembershipChangeFact,
} from "../shared/eligibility";
import { readM03Settings } from "../shared/settings";

export type AttendanceSummary = {
  /** Số kết quả hợp lệ (mẫu số), không gồm buổi hủy và bản đã vô hiệu. */
  recorded: number;
  rate: number | null;
  counts: Record<AttendanceMark, number>;
  warning: boolean;
};

const MARKS: readonly AttendanceMark[] = [
  "PRESENT",
  "LATE",
  "EXCUSED_ABSENCE",
  "UNEXCUSED_ABSENCE",
];

function summarize(
  marks: readonly AttendanceMark[],
  warning: boolean,
): AttendanceSummary {
  const counts = Object.fromEntries(MARKS.map((m) => [m, 0])) as Record<
    AttendanceMark,
    number
  >;
  for (const mark of marks) counts[mark] += 1;
  return {
    recorded: marks.length,
    rate: attendanceRate(marks),
    counts,
    warning,
  };
}

/**
 * Chuyên cần theo membership và theo học viên, cùng quy tắc với ma trận điểm
 * danh của lớp (mục 8.10): bỏ buổi hủy, bản đã vô hiệu và buổi học viên không
 * thuộc roster tại giờ bắt đầu (trừ khi giáo viên ghi ngoại lệ). Cảnh báo của
 * học viên bật khi có ít nhất một lớp vượt ngưỡng.
 */
export async function attendanceSummaries(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  memberships: readonly {
    id: string;
    studentId: string;
    changes: readonly MembershipChangeFact[];
  }[],
) {
  const ids = memberships.map((m) => m.id);
  const [rows, settings] = await Promise.all([
    ids.length
      ? tx.attendance.findMany({
          where: {
            workspaceId,
            voidedAt: null,
            roster: {
              membershipId: { in: ids },
              lesson: { status: { not: "CANCELLED" } },
            },
          },
          select: {
            status: true,
            roster: {
              select: {
                membershipId: true,
                exceptionReason: true,
                lesson: { select: { startsAt: true } },
              },
            },
          },
        })
      : Promise.resolve([]),
    readM03Settings(tx, [
      "attendance.warn_rate_percent",
      "attendance.warn_min_recorded",
      "attendance.warn_consecutive_unexcused",
    ]),
  ]);
  const byId = new Map(memberships.map((m) => [m.id, m]));
  const marksByMembership = new Map<string, AttendanceMark[]>(
    ids.map((id) => [id, []]),
  );
  const marksByStudent = new Map<string, AttendanceMark[]>();
  // Theo thứ tự giờ học để đếm chuỗi vắng không phép liên tiếp.
  const ordered = [...rows].sort(
    (a, b) =>
      a.roster.lesson.startsAt.getTime() - b.roster.lesson.startsAt.getTime(),
  );
  for (const row of ordered) {
    const member = byId.get(row.roster.membershipId);
    if (!member) continue;
    const eligible =
      Boolean(row.roster.exceptionReason) ||
      rosterEligibility(member.changes, row.roster.lesson.startsAt).eligible;
    if (!eligible) continue;
    marksByMembership.get(member.id)!.push(row.status);
    const list = marksByStudent.get(member.studentId) ?? [];
    list.push(row.status);
    marksByStudent.set(member.studentId, list);
  }
  const membership = new Map<string, AttendanceSummary>();
  const warnedStudents = new Set<string>();
  for (const member of memberships) {
    const marks = marksByMembership.get(member.id) ?? [];
    const warning = attendanceWarning(marks, settings);
    if (warning) warnedStudents.add(member.studentId);
    membership.set(member.id, summarize(marks, warning));
  }
  const student = new Map<string, AttendanceSummary>();
  for (const member of memberships)
    if (!student.has(member.studentId))
      student.set(
        member.studentId,
        summarize(
          marksByStudent.get(member.studentId) ?? [],
          warnedStudents.has(member.studentId),
        ),
      );
  return { membership, student };
}
