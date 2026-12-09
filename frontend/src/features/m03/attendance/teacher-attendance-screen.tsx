"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { AbsenceReviewPanel } from "./teacher-absences";
type Tasks = {
  lessons: {
    id: string;
    code: string;
    startsAt: string;
    classId: string;
    classroom: {
      name: string;
      code: string;
      courseId: string;
      course: { name: string };
    };
  }[];
  pendingAbsences: number;
  openDisputes: number;
};
export function TeacherAttendanceScreen() {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [data, setData] = useState<Tasks | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [courseId, setCourseId] = useState("");
  const [classId, setClassId] = useState("");
  const [lessonId, setLessonId] = useState("");
  const load = useCallback(async () => {
    const r = await apiRequest<Tasks>("/api/m03/attendance/tasks");
    if (r.ok) {
      setData(r.data);
      setError(null);
    } else setError(errorText(r.code));
  }, [errorText]);
  useEffect(() => {
    void load();
  }, [load]);
  const courses = [
    ...new Map(
      data?.lessons.map((l) => [
        l.classroom.courseId,
        { id: l.classroom.courseId, name: l.classroom.course.name },
      ]) ?? [],
    ).values(),
  ];
  const classes = [
    ...new Map(
      data?.lessons
        .filter((l) => !courseId || l.classroom.courseId === courseId)
        .map((l) => [l.classId, { id: l.classId, name: l.classroom.name }]) ??
        [],
    ).values(),
  ];
  const visible =
    data?.lessons.filter(
      (l) =>
        (!courseId || l.classroom.courseId === courseId) &&
        (!classId || l.classId === classId) &&
        (!lessonId || l.id === lessonId),
    ) ?? [];
  const filtered = !!(courseId || classId || lessonId);
  return (
    <div className="space-y-5">
      <PageHeader
        title={t("m03AttendanceTitle")}
        description={t("m03AttendanceTasks")}
      />
      {error ? (
        <MascotNotice
          variant="error"
          title={t("m03AttendanceError")}
          description={error}
          action={
            <Button onClick={() => void load()}>
              {t("m03AttendanceRetry")}
            </Button>
          }
        />
      ) : !data ? (
        <MascotLoader active layout="page" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label={t("m03AttendanceLessonsDue")}
              value={data.lessons.length}
            />
            <Stat
              label={t("m03AttendanceAbsencesPending")}
              value={data.pendingAbsences}
            />
            <Stat
              label={t("m03AttendanceDisputesOpen")}
              value={data.openDisputes}
            />
          </div>
          <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
            <label className="text-sm">
              {t("m03AttendanceCourseFilter")}
              <select
                className="mt-1 block min-h-10 min-w-44 rounded-lg border bg-background px-2"
                value={courseId}
                onChange={(e) => {
                  setCourseId(e.target.value);
                  setClassId("");
                  setLessonId("");
                }}
              >
                <option value="">{t("m03AttendanceFilterAll")}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t("m03AttendanceClassFilter")}
              <select
                className="mt-1 block min-h-10 min-w-44 rounded-lg border bg-background px-2"
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setLessonId("");
                }}
              >
                <option value="">{t("m03AttendanceFilterAll")}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {t("m03AttendanceLessonFilter")}
              <select
                className="mt-1 block min-h-10 min-w-32 rounded-lg border bg-background px-2"
                value={lessonId}
                onChange={(e) => setLessonId(e.target.value)}
              >
                <option value="">{t("m03AttendanceFilterAll")}</option>
                {data.lessons
                  .filter((l) => !classId || l.classId === classId)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code}
                    </option>
                  ))}
              </select>
            </label>
            {filtered && (
              <Button
                variant="ghost"
                onClick={() => {
                  setCourseId("");
                  setClassId("");
                  setLessonId("");
                }}
              >
                {t("m03AttendanceClearFilter")}
              </Button>
            )}
            <span className="text-sm text-muted-foreground">
              {visible.length}/{data.lessons.length}
            </span>
          </div>
          <DataPanel title={t("m03AttendanceLessonsDue")}>
            {!visible.length ? (
              <EmptyState
                mascot={filtered ? "thinking" : "empty"}
                title={t(
                  filtered ? "m03AttendanceNoResult" : "m03AttendanceNoTasks",
                )}
              />
            ) : (
              <div className="divide-y">
                {visible.map((l) => (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-4"
                  >
                    <div>
                      <p className="font-medium">
                        {l.classroom.name} · {l.code}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {format.dateTime(new Date(l.startsAt), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </p>
                    </div>
                    <Link
                      className={buttonVariants()}
                      href={`/giaovien/diem-danh/${l.id}`}
                    >
                      {t("m03AttendanceLesson")}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </DataPanel>
          <AbsenceReviewPanel
            classId={classId || undefined}
            onChanged={() => void load()}
          />
        </>
      )}
    </div>
  );
}
function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-3xl font-semibold">{value}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
