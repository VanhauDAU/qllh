"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpen, Plus, School } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  NativeSelect,
  NativeSelectOption,
} from "@qllh/ui/components/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import {
  CourseActions,
  CourseArchiveDialog,
  CourseDeleteDialog,
  CourseFormDialog,
} from "./course-dialogs";
import {
  CursorPager,
  ListSkeleton,
  LoadError,
  SearchField,
} from "./list-parts";
import { ViewModeToggle, accentFor, useViewMode } from "./view-mode";

type Course = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  classCount: number;
  version: number;
};
type CoursePage = { items: Course[]; nextCursor: string | null };

export function CoursesScreen() {
  const t = useTranslations();
  const errorText = useErrorText();
  const [rows, setRows] = useState<Course[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Course | "new" | null>(null);
  const createTrigger = useRef<HTMLButtonElement>(null);
  const [confirming, setConfirming] = useState<Course | null>(null);
  const [deleting, setDeleting] = useState<Course | null>(null);
  const [view, setView] = useViewMode("courses");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set("q", search);
    if (status) params.set("status", status);
    if (cursor) params.set("cursor", cursor);
    const result = await apiRequest<CoursePage>(`/api/m02/courses?${params}`);
    if (result.ok) {
      setRows(result.data.items);
      setNextCursor(result.data.nextCursor);
      setLoadError(null);
    } else setLoadError(result.code);
    setLoading(false);
  }, [search, status, cursor]);

  useEffect(() => {
    void load();
  }, [load]);

  const courseHref = (course: Course) =>
    `/giaovien/khoa-hoc/${encodeURIComponent(course.id)}`;
  const actionsFor = (course: Course) => (
    <CourseActions
      course={course}
      onEdit={() => setEditing(course)}
      onToggleArchive={() => setConfirming(course)}
      onDelete={() => setDeleting(course)}
    />
  );

  return (
    <div>
      <PageHeader
        title={t("m02ClassroomsCoursesTitle")}
        description={t("m02ClassroomsCoursesDescription")}
        actions={
          <Button
            ref={createTrigger}
            className="min-h-11 hover:bg-[var(--primary-hover)]"
            onClick={() => setEditing("new")}
          >
            <Plus aria-hidden />
            {t("m02ClassroomsCreate")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchField
          value={searchDraft}
          onChange={setSearchDraft}
          onSubmit={() => {
            setCursor(null);
            setSearch(searchDraft);
          }}
        />
        <NativeSelect
          aria-label={t("m02ClassroomsStatus")}
          value={status}
          onChange={(event) => {
            setCursor(null);
            setStatus(event.target.value);
          }}
        >
          <NativeSelectOption value="">
            {t("m02ClassroomsAll")}
          </NativeSelectOption>
          <NativeSelectOption value="ACTIVE">
            {t("m02ClassroomsActive")}
          </NativeSelectOption>
          <NativeSelectOption value="ARCHIVED">
            {t("m02ClassroomsArchived")}
          </NativeSelectOption>
        </NativeSelect>
        <ViewModeToggle mode={view} onChange={setView} />
      </div>
      {loading ? (
        <ListSkeleton mode={view} label={t("m02ClassroomsLoading")} />
      ) : loadError ? (
        <LoadError message={errorText(loadError)} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <DataPanel>
          <EmptyState
            icon={BookOpen}
            mascot={search || status ? "thinking" : "empty"}
            title={t("m02ClassroomsEmpty")}
            description={t("m02ClassroomsCoursesEmptyHint")}
          />
        </DataPanel>
      ) : view === "grid" ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((course) => (
            <li
              key={course.id}
              className="group relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition focus-within:ring-3 focus-within:ring-ring/50 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div
                className={cn(
                  "flex items-start gap-3 bg-linear-to-br p-4",
                  accentFor(course.id),
                )}
              >
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-background/80 shadow-xs ring-1 ring-foreground/5">
                  <BookOpen aria-hidden className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-base font-semibold text-foreground">
                    <Link
                      href={courseHref(course)}
                      className="outline-none after:absolute after:inset-0 after:content-['']"
                    >
                      {course.name}
                    </Link>
                  </h2>
                  <p className="font-mono text-xs text-muted-foreground">
                    {course.code}
                  </p>
                </div>
                {actionsFor(course)}
              </div>
              <div className="flex flex-1 flex-col gap-4 p-4">
                <p
                  className={cn(
                    "line-clamp-2 min-h-10 text-sm",
                    course.description
                      ? "text-muted-foreground"
                      : "text-muted-foreground italic",
                  )}
                >
                  {course.description || t("m02ClassroomsNoDescription")}
                </p>
                <div className="mt-auto flex items-center justify-between gap-2">
                  <StatusBadge status={course.status} />
                  <Link
                    href={`/giaovien/lop-hoc?courseId=${encodeURIComponent(course.id)}`}
                    className="relative z-10 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <School aria-hidden className="size-4" />
                    {t("m02ClassroomsClassCountValue", {
                      count: course.classCount,
                    })}
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <DataPanel>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("m02ClassroomsName")}</TableHead>
                <TableHead>{t("m02ClassroomsStatus")}</TableHead>
                <TableHead className="text-right">
                  {t("m02ClassroomsClassCount")}
                </TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">{t("m02ClassroomsActions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((course) => (
                <TableRow key={course.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br",
                          accentFor(course.id),
                        )}
                      >
                        <BookOpen aria-hidden className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <Link
                          href={courseHref(course)}
                          className="block truncate font-medium hover:underline"
                        >
                          {course.name}
                        </Link>
                        <p className="font-mono text-xs text-muted-foreground">
                          {course.code}
                        </p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={course.status} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Link
                      href={`/giaovien/lop-hoc?courseId=${encodeURIComponent(course.id)}`}
                      className="font-medium text-primary tabular-nums hover:underline"
                    >
                      {course.classCount}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right">
                    {actionsFor(course)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </DataPanel>
      )}
      <CursorPager
        hasPrevious={cursor !== null}
        nextCursor={nextCursor}
        onFirst={() => setCursor(null)}
        onNext={setCursor}
      />
      {editing && (
        <CourseFormDialog
          course={editing}
          onClose={() => {
            setEditing(null);
            requestAnimationFrame(() => createTrigger.current?.focus());
          }}
          onSaved={() => void load()}
        />
      )}
      <CourseArchiveDialog
        course={confirming}
        onClose={() => setConfirming(null)}
        onDone={() => void load()}
      />
      <CourseDeleteDialog
        course={deleting}
        onClose={() => setDeleting(null)}
        onDone={() => void load()}
      />
    </div>
  );
}
