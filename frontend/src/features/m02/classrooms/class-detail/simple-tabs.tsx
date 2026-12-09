"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Construction, Download, Pencil, UserPlus } from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { ScheduleSummary } from "../schedule-fields";
import { Card } from "./overview-tab";
import { tabHref, type ClassDetail, type ClassStudent } from "./types";

export function StudentsTab({
  classId,
  students,
  addAction,
}: {
  classId: string;
  students: ClassStudent[] | null;
  /** Nút "Thêm học viên" (chỉ khi lớp đang mở). */
  addAction?: React.ReactNode;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const status = (value: string) =>
    value === "ACTIVE"
      ? t("m02ClassroomsActive")
      : value === "COMPLETED"
        ? t("m02ClassroomsCompleted")
        : value === "PAUSED"
          ? t("m02ClassroomsPaused")
          : value === "TRANSFERRED"
            ? t("m02ClassroomsTransferred")
            : t("m02ClassroomsWithdrawn");
  return (
    <Card
      title={
        students
          ? t("m02ClassroomsStudentsCount", { count: students.length })
          : t("m02ClassroomsTabStudents")
      }
      aside={
        <div className="flex flex-wrap gap-2">
          {students?.length ? (
            <a
              href={`/api/m02/classes/${encodeURIComponent(classId)}/students/export.csv`}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
              download
            >
              <Download aria-hidden />
              {t("m02ClassroomsExportStudents")}
            </a>
          ) : null}
          {addAction}
        </div>
      }
    >
      {students === null ? (
        <p className="text-sm text-muted-foreground">
          {t("m02ClassroomsLoading")}
        </p>
      ) : students.length === 0 ? (
        <div className="grid justify-items-center gap-2 py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <UserPlus aria-hidden className="size-6 text-muted-foreground" />
          </span>
          <p className="font-medium">{t("m02ClassroomsStudentsEmpty")}</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {t("m02ClassroomsStudentsEmptyHint")}
          </p>
          <Link
            href={tabHref("tuyen-sinh")}
            scroll={false}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("m02ClassroomsGoAdmissions")}
          </Link>
          {/* Vẫn cho xuất CSV rỗng (có dòng tiêu đề) để giáo viên lấy mẫu. */}
          <a
            href={`/api/m02/classes/${encodeURIComponent(classId)}/students/export.csv`}
            className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            download
          >
            {t("m02ClassroomsExportStudents")}
          </a>
        </div>
      ) : (
        <div className="-mx-5 -mb-5 border-t">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-5">
                  {t("m02ClassroomsStudentCode")}
                </TableHead>
                <TableHead>{t("m02ClassroomsStudentName")}</TableHead>
                <TableHead>{t("m02ClassroomsStatus")}</TableHead>
                <TableHead className="pr-5">
                  {t("m02ClassroomsJoinedAt")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((student) => (
                <TableRow key={student.id}>
                  <TableCell className="pl-5 font-mono text-xs">
                    {student.code}
                  </TableCell>
                  <TableCell className="font-medium">{student.name}</TableCell>
                  <TableCell>
                    <StatusBadge
                      status={student.status}
                      label={status(student.status)}
                    />
                  </TableCell>
                  <TableCell className="pr-5 text-muted-foreground">
                    {format.dateTime(new Date(student.joinedAt), {
                      dateStyle: "medium",
                    })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}

export function ScheduleTab({ detail }: { detail: ClassDetail }) {
  const t = useTranslations();
  const editable = detail.status === "DRAFT" || detail.status === "ACTIVE";
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card
        title={t("m02ClassroomsPlannedSchedule")}
        className="lg:col-span-2"
        aside={
          editable ? (
            <Link
              href={tabHref("cai-dat", "lich-hoc")}
              scroll={false}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <Pencil aria-hidden />
              {t("m02ClassroomsEditSchedule")}
            </Link>
          ) : null
        }
      >
        <ScheduleSummary
          bare
          value={{
            weekdays: detail.plannedWeekdays ?? [],
            startTime: detail.plannedStartTime ?? "",
            endTime: detail.plannedEndTime ?? "",
            timezone: detail.timezone,
            expectedStart: detail.expectedStart?.slice(0, 10) ?? "",
            expectedEnd: detail.expectedEnd?.slice(0, 10) ?? "",
            sessions: detail.plannedSessions
              ? String(detail.plannedSessions)
              : "",
            autoEnd: false,
          }}
        />
        <p className="mt-4 text-xs text-muted-foreground">
          {t("m02ClassroomsPlannedScheduleHint")}
        </p>
      </Card>
      <ComingTab description={t("m02ClassroomsComingSchedule")} compact />
    </div>
  );
}

export function ComingTab({
  description,
  compact = false,
}: {
  description: string;
  compact?: boolean;
}) {
  const t = useTranslations();
  return (
    <section
      className={
        compact
          ? "grid content-center justify-items-center gap-2 rounded-2xl border border-dashed p-6 text-center"
          : "grid justify-items-center gap-2 rounded-2xl border border-dashed px-6 py-14 text-center"
      }
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-muted">
        <Construction aria-hidden className="size-6 text-muted-foreground" />
      </span>
      <h2 className="font-semibold">{t("m02ClassroomsComingTitle")}</h2>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
    </section>
  );
}
