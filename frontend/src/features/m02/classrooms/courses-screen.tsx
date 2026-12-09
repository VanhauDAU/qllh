"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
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
import { ActionDialog } from "@/features/portals/shared/action-dialog";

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
  const [confirming, setConfirming] = useState<Course | null>(null);
  const [deleting, setDeleting] = useState<Course | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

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

  function openEditor(course: Course | "new") {
    setEditing(course);
    setName(course === "new" ? "" : course.name);
    setDescription(course === "new" ? "" : (course.description ?? ""));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    const result =
      editing === "new"
        ? await apiRequest("/api/m02/courses", {
            method: "POST",
            body: { name, description },
          })
        : await apiRequest(`/api/m02/courses/${editing.id}`, {
            method: "PATCH",
            body: { name, description, expectedVersion: editing.version },
          });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    setEditing(null);
    void load();
  }

  return (
    <div>
      <PageHeader
        title={t("m02ClassroomsCoursesTitle")}
        description={t("m02ClassroomsCoursesDescription")}
        actions={
          <Button onClick={() => openEditor("new")}>
            {t("m02ClassroomsCreate")}
          </Button>
        }
      />
      <DataPanel>
        <form
          className="flex flex-wrap gap-2 border-b p-4"
          onSubmit={(event) => {
            event.preventDefault();
            setCursor(null);
            setSearch(searchDraft);
          }}
        >
          <Input
            aria-label={t("m02ClassroomsSearchPlaceholder")}
            placeholder={t("m02ClassroomsSearchPlaceholder")}
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            className="min-w-48 flex-1"
          />
          <select
            aria-label={t("m02ClassroomsAll")}
            value={status}
            onChange={(event) => {
              setCursor(null);
              setStatus(event.target.value);
            }}
            className="rounded-md border bg-background px-3 text-sm"
          >
            <option value="">{t("m02ClassroomsAll")}</option>
            <option value="ACTIVE">{t("m02ClassroomsActive")}</option>
            <option value="ARCHIVED">{t("m02ClassroomsArchived")}</option>
          </select>
          <Button type="submit" variant="outline">
            {t("m02ClassroomsSearch")}
          </Button>
        </form>
        {loading ? (
          <p className="p-6 text-sm text-muted-foreground">
            {t("m02ClassroomsLoading")}
          </p>
        ) : loadError ? (
          <div className="p-6">
            <p role="alert">{errorText(loadError)}</p>
            <Button onClick={() => void load()}>
              {t("m02ClassroomsRetry")}
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <EmptyState title={t("m02ClassroomsEmpty")} />
        ) : (
          <div className="divide-y">
            {rows.map((course) => (
              <article
                key={course.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="font-medium">
                    {course.name}{" "}
                    <span className="text-sm text-muted-foreground">
                      {course.code}
                    </span>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {course.status === "ACTIVE"
                      ? t("m02ClassroomsActive")
                      : t("m02ClassroomsArchived")}{" "}
                    · {t("m02ClassroomsClassCount")}: {course.classCount}
                  </p>
                </div>
                <div className="flex gap-2">
                  {course.status === "ACTIVE" && (
                    <Button
                      variant="outline"
                      onClick={() => openEditor(course)}
                    >
                      {t("m02ClassroomsEdit")}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    onClick={() => setConfirming(course)}
                  >
                    {course.status === "ACTIVE"
                      ? t("m02ClassroomsArchive")
                      : t("m02ClassroomsRestore")}
                  </Button>
                  {course.classCount === 0 && (
                    <Button
                      variant="destructive"
                      onClick={() => setDeleting(course)}
                    >
                      {t("m02ClassroomsDeleteCourse")}
                    </Button>
                  )}
                </div>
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
      {editing && (
        <Dialog
          open
          onOpenChange={(value) => {
            if (!value) setEditing(null);
          }}
        >
          <DialogContent
            closeLabel={t("modalClose")}
            className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          >
            <form onSubmit={save} className="grid gap-4">
              <DialogHeader>
                <DialogTitle>
                  {editing === "new"
                    ? t("m02ClassroomsCreate")
                    : t("m02ClassroomsEdit")}
                </DialogTitle>
              </DialogHeader>
              <label className="grid gap-1 text-sm">
                {t("m02ClassroomsName")}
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
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditing(null)}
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
      <ActionDialog
        open={Boolean(confirming)}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={
          confirming?.status === "ACTIVE"
            ? t("m02ClassroomsArchive")
            : t("m02ClassroomsRestore")
        }
        description={
          confirming?.status === "ACTIVE"
            ? t("m02ClassroomsArchiveConfirm")
            : t("m02ClassroomsRestoreConfirm")
        }
        submitLabel={
          confirming?.status === "ACTIVE"
            ? t("m02ClassroomsArchive")
            : t("m02ClassroomsRestore")
        }
        reason={false}
        onSubmit={async () => {
          if (!confirming) return { ok: false, code: "BAD_REQUEST" };
          const result = await apiRequest(
            `/api/m02/courses/${confirming.id}/${confirming.status === "ACTIVE" ? "archive" : "restore"}`,
            { method: "POST", body: { expectedVersion: confirming.version } },
          );
          if (result.ok) void load();
          return result;
        }}
      />
      <ActionDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={t("m02ClassroomsDeleteCourse")}
        description={t("m02ClassroomsDeleteCourseConfirm")}
        submitLabel={t("m02ClassroomsDeleteCourse")}
        destructive
        reason={false}
        onSubmit={async () => {
          if (!deleting) return { ok: false, code: "BAD_REQUEST" };
          const result = await apiRequest(`/api/m02/courses/${deleting.id}`, {
            method: "DELETE",
            body: { expectedVersion: deleting.version },
          });
          if (result.ok) void load();
          return result;
        }}
      />
    </div>
  );
}
