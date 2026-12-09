"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";

type Course = { id: string; code: string; name: string; status: string };
type Classroom = {
  id: string;
  code: string;
  name: string;
  status: string;
  capacity: number;
  mode: string;
  course: Course;
};
type Page<T> = { items: T[]; nextCursor: string | null };

export function ClassesScreen() {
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
  const [filterCourse, setFilterCourse] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState("createdAt");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [courseId, setCourseId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [capacity, setCapacity] = useState(20);
  const [mode, setMode] = useState<"ONLINE" | "IN_PERSON">("ONLINE");
  const [location, setLocation] = useState("");
  const [meetingUrl, setMeetingUrl] = useState("");
  const [baseFee, setBaseFee] = useState("0");
  const [expectedStart, setExpectedStart] = useState("");
  const [expectedEnd, setExpectedEnd] = useState("");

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
        if (result.ok) {
          setCourses(result.data.items);
          setCourseId(
            (current) =>
              current ||
              result.data.items.find((item) => item.status === "ACTIVE")?.id ||
              "",
          );
        }
      },
    );
  }, []);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    const result = await apiRequest("/api/m02/classes", {
      method: "POST",
      body: {
        courseId,
        name,
        description,
        capacity,
        mode,
        location,
        meetingUrl: mode === "ONLINE" && meetingUrl ? meetingUrl : null,
        expectedStart: expectedStart || null,
        expectedEnd: expectedEnd || null,
        baseFee,
        timezone: "Asia/Ho_Chi_Minh",
      },
    });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    setOpen(false);
    void load();
  }

  return (
    <div>
      <PageHeader
        title={t("m02ClassroomsClassesTitle")}
        description={t("m02ClassroomsClassesDescription")}
        actions={
          <Button
            onClick={() => setOpen(true)}
            disabled={!courses.some((course) => course.status === "ACTIVE")}
          >
            {t("m02ClassroomsClassCreate")}
          </Button>
        }
      />
      {!courses.some((course) => course.status === "ACTIVE") && (
        <p className="mb-4 text-sm text-muted-foreground">
          {t("m02ClassroomsNoCourses")}
        </p>
      )}
      <DataPanel>
        <form
          className="flex flex-wrap gap-2 border-b p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setCursor(null);
            setQ(qDraft);
          }}
        >
          <Input
            aria-label={t("m02ClassroomsSearchPlaceholder")}
            placeholder={t("m02ClassroomsSearchPlaceholder")}
            value={qDraft}
            onChange={(event) => setQDraft(event.target.value)}
            className="min-w-48 flex-1"
          />
          <select
            aria-label={t("m02ClassroomsFilterStatus")}
            value={status}
            onChange={(event) => {
              setCursor(null);
              setStatus(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t("m02ClassroomsAll")}</option>
            <option value="DRAFT">{t("m02ClassroomsDraft")}</option>
            <option value="ACTIVE">{t("m02ClassroomsActive")}</option>
            <option value="COMPLETED">{t("m02ClassroomsCompleted")}</option>
            <option value="ARCHIVED">{t("m02ClassroomsArchived")}</option>
          </select>
          <select
            aria-label={t("m02ClassroomsAdmission")}
            value={admission}
            onChange={(event) => {
              setCursor(null);
              setAdmission(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t("m02ClassroomsAdmission")}</option>
            <option value="NOT_OPEN">{t("m02ClassroomsNotOpen")}</option>
            <option value="SCHEDULED">{t("m02ClassroomsScheduled")}</option>
            <option value="OPEN">{t("m02ClassroomsOpen")}</option>
            <option value="CLOSED">{t("m02ClassroomsClosed")}</option>
          </select>
          <select
            aria-label={t("m02ClassroomsMode")}
            value={filterMode}
            onChange={(event) => {
              setCursor(null);
              setFilterMode(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t("m02ClassroomsMode")}</option>
            <option value="ONLINE">{t("m02ClassroomsOnline")}</option>
            <option value="IN_PERSON">{t("m02ClassroomsInPerson")}</option>
          </select>
          <select
            aria-label={t("m02ClassroomsCourse")}
            value={filterCourse}
            onChange={(event) => {
              setCursor(null);
              setFilterCourse(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t("m02ClassroomsCourse")}</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-sm">
            {t("m02ClassroomsFrom")}
            <Input
              type="date"
              value={from}
              onChange={(event) => {
                setCursor(null);
                setFrom(event.target.value);
              }}
            />
          </label>
          <label className="flex items-center gap-1 text-sm">
            {t("m02ClassroomsTo")}
            <Input
              type="date"
              value={to}
              onChange={(event) => {
                setCursor(null);
                setTo(event.target.value);
              }}
            />
          </label>
          <select
            aria-label={t("m02ClassroomsSortNewest")}
            value={sort}
            onChange={(event) => {
              setCursor(null);
              setSort(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="createdAt">{t("m02ClassroomsSortNewest")}</option>
            <option value="name">{t("m02ClassroomsSortName")}</option>
            <option value="expectedStart">{t("m02ClassroomsSortStart")}</option>
            <option value="updatedAt">{t("m02ClassroomsSortUpdated")}</option>
          </select>
          <Button type="submit" variant="outline">
            {t("m02ClassroomsSearch")}
          </Button>
        </form>
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground">
            {t("m02ClassroomsLoading")}
          </p>
        ) : error ? (
          <div className="p-6">
            <p role="alert">{errorText(error)}</p>
            <Button onClick={() => void load()}>
              {t("m02ClassroomsRetry")}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title={t("m02ClassroomsEmpty")} />
        ) : (
          <div className="divide-y">
            {rows.map((row) => (
              <article
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="font-medium">
                    {row.name}{" "}
                    <span className="text-sm text-muted-foreground">
                      {row.code}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {row.course.name} ·{" "}
                    {row.status === "DRAFT"
                      ? t("m02ClassroomsDraft")
                      : row.status === "ACTIVE"
                        ? t("m02ClassroomsActive")
                        : row.status === "COMPLETED"
                          ? t("m02ClassroomsCompleted")
                          : t("m02ClassroomsArchived")}{" "}
                    · {t("m02ClassroomsCapacity")}: {row.capacity}
                  </p>
                </div>
                <Link
                  href={`/giaovien/lop-hoc/${row.id}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  {t("m02ClassroomsDetails")}
                </Link>
              </article>
            ))}
          </div>
        )}
        {nextCursor && (
          <div className="border-t p-4">
            <Button variant="outline" onClick={() => setCursor(nextCursor)}>
              {t("m02ClassroomsNext")}
            </Button>
          </div>
        )}
      </DataPanel>
      {open && (
        <Dialog
          open
          onOpenChange={(value) => {
            if (!value) setOpen(false);
          }}
        >
          <DialogContent
            closeLabel={t("modalClose")}
            className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"
          >
            <form onSubmit={create} className="grid gap-3">
              <DialogHeader>
                <DialogTitle>{t("m02ClassroomsClassCreate")}</DialogTitle>
              </DialogHeader>
              <label className="grid gap-1 text-sm">
                {t("m02ClassroomsCourse")}
                <select
                  required
                  value={courseId}
                  onChange={(event) => setCourseId(event.target.value)}
                  className="rounded-md border bg-background p-2"
                >
                  {courses
                    .filter((course) => course.status === "ACTIVE")
                    .map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="grid gap-1 text-sm">
                {t("m02ClassroomsClassName")}
                <Input
                  required
                  minLength={2}
                  maxLength={150}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="grid gap-1 text-sm">
                {t("m02ClassroomsDescription")}
                <Textarea
                  maxLength={5000}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsCapacity")}
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={capacity}
                    onChange={(event) =>
                      setCapacity(Number(event.target.value))
                    }
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsFee")}
                  <Input
                    inputMode="numeric"
                    pattern="[0-9]+"
                    value={baseFee}
                    onChange={(event) => setBaseFee(event.target.value)}
                  />
                </label>
              </div>
              <label className="grid gap-1 text-sm">
                {t("m02ClassroomsMode")}
                <select
                  value={mode}
                  onChange={(event) =>
                    setMode(event.target.value as typeof mode)
                  }
                  className="rounded-md border bg-background p-2"
                >
                  <option value="ONLINE">{t("m02ClassroomsOnline")}</option>
                  <option value="IN_PERSON">
                    {t("m02ClassroomsInPerson")}
                  </option>
                </select>
              </label>
              {mode === "ONLINE" ? (
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsMeetingUrl")}
                  <Input
                    type="url"
                    value={meetingUrl}
                    onChange={(event) => setMeetingUrl(event.target.value)}
                  />
                </label>
              ) : (
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsLocation")}
                  <Input
                    maxLength={300}
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                  />
                </label>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsStart")}
                  <Input
                    type="date"
                    value={expectedStart}
                    onChange={(event) => setExpectedStart(event.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t("m02ClassroomsEnd")}
                  <Input
                    type="date"
                    value={expectedEnd}
                    onChange={(event) => setExpectedEnd(event.target.value)}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOpen(false)}
                >
                  {t("m02ClassroomsCancel")}
                </Button>
                <Button type="submit" disabled={saving}>
                  {t("m02ClassroomsSave")}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
