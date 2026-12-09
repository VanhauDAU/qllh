"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  ExternalLink,
  Pencil,
  Plus,
  School,
  Trash2,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { BackButton } from "@/features/portals/shared/back-navigation";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { ClassCreateDialog } from "./class-create-dialog";
import { ClassCollection, type ClassListItem } from "./class-list";
import {
  CourseArchiveDialog,
  CourseDeleteDialog,
  CourseFormDialog,
  type EditableCourse,
} from "./course-dialogs";
import { CursorPager, ListSkeleton, LoadError } from "./list-parts";
import { ViewModeToggle, accentFor, useViewMode } from "./view-mode";

type CourseDetail = EditableCourse & {
  code: string;
  updatedAt: string;
  classesByStatus: Record<
    "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED",
    number
  >;
};
type Page<T> = { items: T[]; nextCursor: string | null };

export function CourseDetailScreen({ courseId }: { courseId: string }) {
  const t = useTranslations();
  const errorText = useErrorText();
  const format = useFormatter();
  const router = useRouter();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [courseError, setCourseError] = useState<string | null>(null);
  const [classes, setClasses] = useState<ClassListItem[]>([]);
  const [classesError, setClassesError] = useState<string | null>(null);
  const [classesLoading, setClassesLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [view, setView] = useViewMode("course-classes");
  const [editing, setEditing] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [creating, setCreating] = useState(false);

  const loadCourse = useCallback(async () => {
    const result = await apiRequest<CourseDetail>(
      `/api/m02/courses/${encodeURIComponent(courseId)}`,
    );
    if (result.ok) {
      setCourse(result.data);
      setCourseError(null);
    } else setCourseError(result.code);
  }, [courseId]);

  const loadClasses = useCallback(async () => {
    setClassesLoading(true);
    const params = new URLSearchParams({
      courseId,
      includeArchived: "true",
      sort: "createdAt",
      limit: "24",
    });
    if (cursor) params.set("cursor", cursor);
    const result = await apiRequest<Page<ClassListItem>>(
      `/api/m02/classes?${params}`,
    );
    if (result.ok) {
      setClasses(result.data.items);
      setNextCursor(result.data.nextCursor);
      setClassesError(null);
    } else setClassesError(result.code);
    setClassesLoading(false);
  }, [courseId, cursor]);

  useEffect(() => {
    void loadCourse();
  }, [loadCourse]);
  useEffect(() => {
    void loadClasses();
  }, [loadClasses]);

  const refresh = () => {
    void loadCourse();
    void loadClasses();
  };

  const back = (
    <BackButton
      fallbackHref="/giaovien/khoa-hoc"
      fallbackLabel={t("m02ClassroomsCoursesTitle")}
    />
  );

  if (courseError)
    return (
      <div>
        {back}
        {courseError === "COURSE_NOT_FOUND" ? (
          <DataPanel>
            <EmptyState icon={BookOpen} title={errorText(courseError)} />
          </DataPanel>
        ) : (
          <LoadError
            message={errorText(courseError)}
            onRetry={() => void loadCourse()}
          />
        )}
      </div>
    );

  if (!course)
    return (
      <div aria-busy="true">
        {back}
        <Skeleton className="mb-6 h-44 rounded-2xl" />
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-20 rounded-xl" />
          ))}
        </div>
        <ListSkeleton mode={view} label={t("m02ClassroomsLoadingClasses")} />
      </div>
    );

  const active = course.status === "ACTIVE";
  const stats = [
    [t("m02ClassroomsTotalClasses"), course.classCount, "text-foreground"],
    [
      t("m02ClassroomsDraft"),
      course.classesByStatus.DRAFT,
      "text-amber-600 dark:text-amber-400",
    ],
    [
      t("m02ClassroomsActive"),
      course.classesByStatus.ACTIVE,
      "text-emerald-600 dark:text-emerald-400",
    ],
    [
      t("m02ClassroomsCompleted"),
      course.classesByStatus.COMPLETED,
      "text-sky-600 dark:text-sky-400",
    ],
    [
      t("m02ClassroomsArchived"),
      course.classesByStatus.ARCHIVED,
      "text-muted-foreground",
    ],
  ] as const;

  return (
    <div>
      {back}
      <section className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs">
        <div
          className={cn(
            "flex flex-col gap-4 bg-linear-to-br p-5 sm:flex-row sm:items-start sm:p-6",
            accentFor(course.id),
          )}
        >
          <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-background/85 shadow-xs ring-1 ring-foreground/5">
            <BookOpen aria-hidden className="size-7" />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">
                {course.name}
              </h1>
              <StatusBadge status={course.status} />
            </div>
            <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              <span className="font-mono">{course.code}</span>
              <span>
                {t("m02ClassroomsUpdatedAt", {
                  date: format.dateTime(new Date(course.updatedAt), {
                    dateStyle: "medium",
                  }),
                })}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {active && (
              <Button variant="outline" onClick={() => setEditing(true)}>
                <Pencil aria-hidden />
                {t("m02ClassroomsEdit")}
              </Button>
            )}
            <Button variant="outline" onClick={() => setArchiving(true)}>
              {active ? (
                <Archive aria-hidden />
              ) : (
                <ArchiveRestore aria-hidden />
              )}
              {active ? t("m02ClassroomsArchive") : t("m02ClassroomsRestore")}
            </Button>
            {course.classCount === 0 && (
              <Button variant="destructive" onClick={() => setDeleting(true)}>
                <Trash2 aria-hidden />
                {t("m02ClassroomsDeleteCourse")}
              </Button>
            )}
          </div>
        </div>
        <div className="p-5 sm:p-6">
          <p
            className={cn(
              "max-w-3xl text-sm whitespace-pre-line",
              course.description
                ? "text-foreground/90"
                : "text-muted-foreground italic",
            )}
          >
            {course.description || t("m02ClassroomsNoDescription")}
          </p>
        </div>
      </section>

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stats.map(([label, value, tone]) => (
          <div key={label} className="rounded-xl border bg-card p-4 shadow-xs">
            <dt className="text-xs font-medium text-muted-foreground">
              {label}
            </dt>
            <dd
              className={cn("mt-1 text-2xl font-semibold tabular-nums", tone)}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="course-classes">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="course-classes" className="text-lg font-semibold">
            {t("m02ClassroomsCourseClasses")}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/giaovien/lop-hoc?courseId=${encodeURIComponent(course.id)}`}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <ExternalLink aria-hidden />
              {t("m02ClassroomsViewAllClasses")}
            </Link>
            {active && (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus aria-hidden />
                {t("m02ClassroomsCreateClassInCourse")}
              </Button>
            )}
            <ViewModeToggle mode={view} onChange={setView} />
          </div>
        </div>
        {!active && (
          <p className="mb-3 rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
            {t("m02ClassroomsCourseArchivedNote")}
          </p>
        )}
        {classesLoading ? (
          <ListSkeleton mode={view} label={t("m02ClassroomsLoadingClasses")} />
        ) : classesError ? (
          <LoadError
            message={errorText(classesError)}
            onRetry={() => void loadClasses()}
          />
        ) : classes.length === 0 ? (
          <DataPanel>
            <EmptyState
              icon={School}
              title={t("m02ClassroomsCourseClassesEmpty")}
              description={
                active ? t("m02ClassroomsClassesEmptyHint") : undefined
              }
            />
          </DataPanel>
        ) : (
          <ClassCollection rows={classes} view={view} showCourse={false} />
        )}
        <CursorPager
          hasPrevious={cursor !== null}
          nextCursor={nextCursor}
          onFirst={() => setCursor(null)}
          onNext={setCursor}
        />
      </section>

      {editing && (
        <CourseFormDialog
          course={course}
          onClose={() => setEditing(false)}
          onSaved={() => void loadCourse()}
        />
      )}
      <CourseArchiveDialog
        course={archiving ? course : null}
        onClose={() => setArchiving(false)}
        onDone={refresh}
      />
      <CourseDeleteDialog
        course={deleting ? course : null}
        onClose={() => setDeleting(false)}
        onDone={() => router.push("/giaovien/khoa-hoc")}
      />
      {creating && (
        <ClassCreateDialog
          open
          onOpenChange={setCreating}
          courses={[course]}
          defaultCourseId={course.id}
          onCreated={refresh}
        />
      )}
    </div>
  );
}
