"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { ClassTabProps } from "../shared/coming";
import { StatusBadge, type Mark } from "./status";
import { AbsenceReviewPanel } from "./teacher-absences";

type Cell = {
  lessonId: string;
  eligible: boolean;
  status: Mark | null;
  ineligibleReason: string | null;
  studentNote: string | null;
  pending: boolean;
};
type Matrix = {
  classroom: { name: string };
  lessons: {
    id: string;
    code: string;
    startsAt: string;
    attendanceVersion: number;
    status: string;
  }[];
  rows: {
    membershipId: string;
    studentId: string;
    studentName: string;
    studentCode: string;
    cells: Cell[];
    rate: number | null;
    warning: boolean;
    pending: number;
  }[];
  counts: {
    present: number;
    late: number;
    excused: number;
    unexcused: number;
    pending: number;
    paused: number;
    cancelled: number;
  };
  rate: number | null;
};
type Filter = "all" | "pending" | "done";
export function ClassAttendanceTab({ classId, readOnly }: ClassTabProps) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [filter, setFilter] = useState<Filter>("all");
  // Cache: quay lại tab hiện bảng ngay rồi làm mới ngầm.
  const matrix = useApiQuery<Matrix>(
    `/api/m03/classes/${classId}/attendance/matrix`,
  );
  const data = matrix.data ?? null;
  const error = !data && matrix.error ? errorText(matrix.error.code) : null;
  const load = () => matrix.refetch();
  const visible = useMemo(
    () =>
      data?.lessons.filter(
        (l) =>
          filter === "all" ||
          (filter === "pending"
            ? l.attendanceVersion === 0
            : l.attendanceVersion > 0),
      ) ?? [],
    [data, filter],
  );
  if (error)
    return (
      <MascotNotice
        variant="error"
        title={t("m03AttendanceError")}
        description={error}
        action={
          <Button onClick={() => void load()}>{t("m03AttendanceRetry")}</Button>
        }
      />
    );
  if (!data) return <MascotLoader active layout="page" />;
  if (!data.lessons.length)
    return (
      <EmptyState
        mascot="empty"
        title={t("m03AttendanceNoData")}
        description={t("m03AttendanceNoDataHint")}
      />
    );
  const rate = (n: number | null) =>
    n === null
      ? t("m03AttendanceNoRate")
      : `${format.number(n, { maximumFractionDigits: 2, minimumFractionDigits: 2 })}%`;
  const status = (c: Cell) =>
    c.status ? (
      <StatusBadge status={c.status} />
    ) : c.pending ? (
      <span className="text-xs text-amber-700 dark:text-amber-300">
        {t("m03AttendancePending")}
      </span>
    ) : (
      <span className="text-muted-foreground">—</span>
    );
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat value={rate(data.rate)} label={t("m03AttendanceRate")} />
        <Stat
          value={String(data.counts.present + data.counts.late)}
          label={t("m03AttendancePresent")}
        />
        <Stat
          value={String(data.counts.excused + data.counts.unexcused)}
          label={t("m03AttendanceAbsences")}
        />
        <Stat
          value={String(data.counts.pending)}
          label={t("m03AttendancePending")}
        />
      </div>
      <DataPanel
        title={t("m03AttendanceMatrix")}
        description={`${data.rows.length} ${t("m03AttendanceStudents")} · ${data.lessons.length} ${t("m03AttendanceLessons")}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <select
              className="min-h-10 rounded-lg border bg-background px-3 text-sm"
              aria-label={t("m03AttendanceMatrix")}
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              <option value="all">
                {t("m03AttendanceFilterAll")} ({data.lessons.length})
              </option>
              <option value="pending">
                {t("m03AttendanceFilterPending")} (
                {data.lessons.filter((l) => l.attendanceVersion === 0).length})
              </option>
              <option value="done">
                {t("m03AttendanceFilterDone")} (
                {data.lessons.filter((l) => l.attendanceVersion > 0).length})
              </option>
            </select>
            {filter !== "all" && (
              <Button variant="ghost" onClick={() => setFilter("all")}>
                {t("m03AttendanceClearFilter")}
              </Button>
            )}
            <a
              className={buttonVariants({ variant: "outline" })}
              href={`/api/m03/classes/${classId}/attendance/export.csv`}
            >
              {t("m03AttendanceExport")}
            </a>
          </div>
        }
      >
        {!visible.length ? (
          <EmptyState mascot="thinking" title={t("m03AttendanceNoResult")} />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="sticky left-0 z-10 min-w-48 bg-muted p-3 text-left">
                      {t("m03AttendanceStudents")}
                    </th>
                    {visible.map((l) => (
                      <th key={l.id} className="min-w-32 p-3 text-center">
                        <Link
                          className="hover:underline"
                          href={`/giaovien/diem-danh/${l.id}`}
                        >
                          {l.code}
                          <br />
                          {format.dateTime(new Date(l.startsAt), {
                            day: "2-digit",
                            month: "2-digit",
                          })}
                        </Link>
                      </th>
                    ))}
                    <th className="min-w-32 p-3 text-right">
                      {t("m03AttendanceRate")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.membershipId} className="border-b last:border-0">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 bg-card p-3 text-left"
                      >
                        <Link
                          href={`/giaovien/hoc-vien/${encodeURIComponent(r.studentId)}`}
                          className="rounded-sm font-medium underline-offset-4 outline-none transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                        >
                          {r.studentName}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {r.studentCode}
                          {r.warning ? ` · ${t("m03AttendanceWarning")}` : ""}
                        </span>
                      </th>
                      {visible.map((l) => {
                        const c = r.cells.find((x) => x.lessonId === l.id)!;
                        return (
                          <td
                            key={l.id}
                            className="p-3 text-center"
                            title={c.studentNote ?? undefined}
                          >
                            {status(c)}
                          </td>
                        );
                      })}
                      <td className="p-3 text-right font-semibold">
                        {rate(r.rate)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="divide-y md:hidden">
              {data.rows.map((r) => (
                <details key={r.membershipId} className="p-4">
                  <summary className="flex cursor-pointer justify-between gap-3 font-medium">
                    <span>
                      {r.studentName}
                      <small className="block text-muted-foreground">
                        {r.studentCode}
                      </small>
                    </span>
                    <span>{rate(r.rate)}</span>
                  </summary>
                  <div className="mt-3 space-y-2">
                    <Link
                      href={`/giaovien/hoc-vien/${encodeURIComponent(r.studentId)}`}
                      className="inline-flex rounded-sm text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:underline focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      {t("m03AttendanceOpenStudent")}
                    </Link>
                    {visible.map((l) => {
                      const c = r.cells.find((x) => x.lessonId === l.id)!;
                      return (
                        <div
                          key={l.id}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <Link
                            href={`/giaovien/diem-danh/${l.id}`}
                            className="underline"
                          >
                            {l.code} ·{" "}
                            {format.dateTime(new Date(l.startsAt), {
                              dateStyle: "short",
                            })}
                          </Link>
                          {status(c)}
                        </div>
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
          </>
        )}
      </DataPanel>
      <AbsenceReviewPanel classId={classId} />
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {data.lessons
            .filter(
              (l) => l.attendanceVersion === 0 && l.status !== "CANCELLED",
            )
            .slice(0, 3)
            .map((l) => (
              <Link
                key={l.id}
                className={buttonVariants({ variant: "outline" })}
                href={`/giaovien/diem-danh/${l.id}`}
              >
                {t("m03AttendanceLesson")} · {l.code}
              </Link>
            ))}
        </div>
      )}
    </div>
  );
}
function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-2xl font-semibold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
