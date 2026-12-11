"use client";

import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/features/m02/classrooms/class-detail/overview-tab";
import { StudentAttendanceTab } from "../../attendance/student-attendance-tab";
import { AttendanceMeter } from "../student-parts";
import { AttendanceCard } from "./overview-tab";
import type { Student } from "./types";

/**
 * Điểm danh: tổng hợp (cùng quy tắc thống kê với ma trận lớp) và theo từng
 * lớp ở trên, nhật ký từng buổi ở dưới.
 */
export function AttendanceTab({ student }: { student: Student }) {
  const t = useTranslations();
  const locale = useLocale();
  const classes = student.memberships.filter(
    (m) => (m.attendance?.recorded ?? 0) > 0,
  );
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t("m03StudentsAttendanceAll")}>
          <AttendanceCard student={student} />
        </Card>
        <Card
          title={t("m03StudentsAttendanceByClass")}
          className="lg:col-span-2"
        >
          {classes.length ? (
            <ul className="divide-y">
              {classes.map((member) => (
                <li
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
                >
                  <span className="min-w-0 text-sm font-medium break-words">
                    {member.className}
                  </span>
                  <AttendanceMeter
                    summary={member.attendance}
                    locale={locale}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("m03StudentsNoAttendanceHint")}
            </p>
          )}
        </Card>
      </div>
      <StudentAttendanceTab studentId={student.id} />
    </div>
  );
}
