"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  BookOpen,
  Info,
  Plus,
  School,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { ClassCreateDialog } from "./class-create-dialog";
import { ClassCollection, type ClassListItem } from "./class-list";
import {
  CursorPager,
  ListSkeleton,
  LoadError,
  SearchField,
} from "./list-parts";
import { ViewModeToggle, useViewMode } from "./view-mode";

type Course = { id: string; code: string; name: string; status: string };
type Classroom = ClassListItem;
type Page<T> = { items: T[]; nextCursor: string | null };

export function ClassesScreen({
  initialCourseId = "",
}: {
  initialCourseId?: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [rows, setRows] = useState<Classroom[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [qDraft, setQDraft] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [admission, setAdmission] = useState("");
  const [filterMode, setFilterMode] = useState("");
  const [filterCourse, setFilterCourse] = useState(initialCourseId);
  const [showFilters, setShowFilters] = useState(Boolean(initialCourseId));
  const [view, setView] = useViewMode("classes");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("createdAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const createTrigger = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams({ sort });
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (admission) params.set("admission", admission);
    if (filterMode) params.set("mode", filterMode);
    if (filterCourse) params.set("courseId", filterCourse);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (cursor) params.set("cursor", cursor);
    const result = await apiRequest<Page<Classroom>>(
      `/api/m02/classes?${params}`,
    );
    if (result.ok) {
      setRows(result.data.items);
      setNextCursor(result.data.nextCursor);
      setError(null);
    } else setError(result.code);
    setLoading(false);
  }, [q, status, admission, filterMode, filterCourse, from, to, sort, cursor]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void apiRequest<Page<Course>>("/api/m02/courses?limit=100").then(
      (result) => {
        if (result.ok) setCourses(result.data.items);
      },
    );
  }, []);

  const hasActiveCourse = courses.some((course) => course.status === "ACTIVE");
  const advancedCount = [admission, filterMode, filterCourse, from, to].filter(
    Boolean,
  ).length;
  const reset = (apply: () => void) => {
    setCursor(null);
    apply();
  };
  return (
    <div>
      <PageHeader
        title={t("m02ClassroomsClassesTitle")}
        description={t("m02ClassroomsClassesDescription")}
        actions={
          <Button
            ref={createTrigger}
            className="min-h-11 hover:bg-[var(--primary-hover)]"
            onClick={() => setOpen(true)}
            disabled={!hasActiveCourse}
          >
            <Plus aria-hidden />
            {t("m02ClassroomsClassCreate")}
          </Button>
        }
      />
      {!hasActiveCourse && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed bg-muted/30 p-4 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Info aria-hidden className="size-4" />
            {t("m02ClassroomsNoCourses")}
          </span>
          <Link
            href="/giaovien/khoa-hoc"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <BookOpen aria-hidden />
            {t("m02ClassroomsCoursesTitle")}
          </Link>
        </div>
      )}
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            value={qDraft}
            onChange={setQDraft}
            onSubmit={() => reset(() => setQ(qDraft))}
          />
          <NativeSelect
            aria-label={t("m02ClassroomsFilterStatus")}
            value={status}
            onChange={(event) => reset(() => setStatus(event.target.value))}
          >
            <NativeSelectOption value="">
              {t("m02ClassroomsAll")}
            </NativeSelectOption>
            <NativeSelectOption value="DRAFT">
              {t("m02ClassroomsDraft")}
            </NativeSelectOption>
            <NativeSelectOption value="ACTIVE">
              {t("m02ClassroomsActive")}
            </NativeSelectOption>
            <NativeSelectOption value="COMPLETED">
              {t("m02ClassroomsCompleted")}
            </NativeSelectOption>
            <NativeSelectOption value="ARCHIVED">
              {t("m02ClassroomsArchived")}
            </NativeSelectOption>
          </NativeSelect>
          <NativeSelect
            aria-label={t("m02ClassroomsSort")}
            value={sort}
            onChange={(event) => reset(() => setSort(event.target.value))}
          >
            <NativeSelectOption value="createdAt">
              {t("m02ClassroomsSortNewest")}
            </NativeSelectOption>
            <NativeSelectOption value="name">
              {t("m02ClassroomsSortName")}
            </NativeSelectOption>
            <NativeSelectOption value="expectedStart">
              {t("m02ClassroomsSortStart")}
            </NativeSelectOption>
            <NativeSelectOption value="updatedAt">
              {t("m02ClassroomsSortUpdated")}
            </NativeSelectOption>
          </NativeSelect>
          <Button
            variant={showFilters || advancedCount ? "secondary" : "outline"}
            aria-expanded={showFilters}
            aria-controls="class-filters"
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal aria-hidden />
            {t("m02ClassroomsFilters")}
            {advancedCount > 0 && (
              <span className="ml-0.5 inline-flex size-5 items-center justify-center rounded-full bg-primary text-[0.7rem] font-semibold text-primary-foreground tabular-nums">
                {advancedCount}
              </span>
            )}
          </Button>
          <ViewModeToggle mode={view} onChange={setView} />
        </div>
        {showFilters && (
          <div
            id="class-filters"
            className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              {t("m02ClassroomsAdmission")}
              <NativeSelect
                className="w-full"
                value={admission}
                onChange={(event) =>
                  reset(() => setAdmission(event.target.value))
                }
              >
                <NativeSelectOption value="">
                  {t("m02ClassroomsAllAdmission")}
                </NativeSelectOption>
                <NativeSelectOption value="NOT_OPEN">
                  {t("m02ClassroomsNotOpen")}
                </NativeSelectOption>
                <NativeSelectOption value="SCHEDULED">
                  {t("m02ClassroomsScheduled")}
                </NativeSelectOption>
                <NativeSelectOption value="OPEN">
                  {t("m02ClassroomsOpen")}
                </NativeSelectOption>
                <NativeSelectOption value="CLOSED">
                  {t("m02ClassroomsClosed")}
                </NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              {t("m02ClassroomsMode")}
              <NativeSelect
                className="w-full"
                value={filterMode}
                onChange={(event) =>
                  reset(() => setFilterMode(event.target.value))
                }
              >
                <NativeSelectOption value="">
                  {t("m02ClassroomsAllModes")}
                </NativeSelectOption>
                <NativeSelectOption value="ONLINE">
                  {t("m02ClassroomsOnline")}
                </NativeSelectOption>
                <NativeSelectOption value="IN_PERSON">
                  {t("m02ClassroomsInPerson")}
                </NativeSelectOption>
              </NativeSelect>
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              {t("m02ClassroomsCourse")}
              <NativeSelect
                className="w-full"
                value={filterCourse}
                onChange={(event) =>
                  reset(() => setFilterCourse(event.target.value))
                }
              >
                <NativeSelectOption value="">
                  {t("m02ClassroomsAllCourses")}
                </NativeSelectOption>
                {courses.map((course) => (
                  <NativeSelectOption key={course.id} value={course.id}>
                    {course.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              {t("m02ClassroomsFrom")}
              <Input
                type="date"
                value={from}
                onChange={(event) => reset(() => setFrom(event.target.value))}
              />
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-muted-foreground">
              {t("m02ClassroomsTo")}
              <Input
                type="date"
                value={to}
                onChange={(event) => reset(() => setTo(event.target.value))}
              />
            </label>
            {advancedCount > 0 && (
              <div className="sm:col-span-2 lg:col-span-5">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    reset(() => {
                      setAdmission("");
                      setFilterMode("");
                      setFilterCourse("");
                      setFrom("");
                      setTo("");
                    })
                  }
                >
                  <X aria-hidden />
                  {t("m02ClassroomsClearFilters")}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      {loading ? (
        <ListSkeleton mode={view} label={t("m02ClassroomsLoadingClasses")} />
      ) : error ? (
        <LoadError message={errorText(error)} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <DataPanel>
          <EmptyState
            icon={School}
            mascot={q || status || advancedCount > 0 ? "thinking" : "empty"}
            title={t("m02ClassroomsClassesEmpty")}
            description={t("m02ClassroomsClassesEmptyHint")}
          />
        </DataPanel>
      ) : (
        <ClassCollection rows={rows} view={view} />
      )}
      <CursorPager
        hasPrevious={cursor !== null}
        nextCursor={nextCursor}
        onFirst={() => setCursor(null)}
        onNext={setCursor}
      />
      {open && (
        <ClassCreateDialog
          open
          onOpenChange={(value) => {
            setOpen(value);
            if (!value)
              requestAnimationFrame(() => createTrigger.current?.focus());
          }}
          courses={courses}
          defaultCourseId={filterCourse}
          onCreated={() => void load()}
        />
      )}
    </div>
  );
}
