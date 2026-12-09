"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import { M02_LIMITS } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { FormField } from "./form-fields";
import { maxLengthError, nameError } from "./form-logic";

export type EditableCourse = {
  id: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  classCount: number;
  version: number;
};

/** Tạo/sửa khóa học; lỗi tên và mô tả hiện ngay khi gõ. Mount khi mở để khởi tạo giá trị. */
export function CourseFormDialog({
  course,
  onClose,
  onSaved,
}: {
  course: EditableCourse | "new";
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const initialName = course === "new" ? "" : course.name;
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(
    course === "new" ? "" : (course.description ?? ""),
  );
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameProblem = nameError(name);
  const descriptionProblem = maxLengthError(
    description,
    M02_LIMITS.descriptionMax,
  );

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (nameProblem || descriptionProblem) {
      toast.error(t("m02ClassroomsFixErrors"));
      return;
    }
    setSaving(true);
    const result =
      course === "new"
        ? await apiRequest("/api/m02/courses", {
            method: "POST",
            body: { name: name.trim(), description },
          })
        : await apiRequest(`/api/m02/courses/${course.id}`, {
            method: "PATCH",
            body: {
              name: name.trim(),
              description,
              expectedVersion: course.version,
            },
          });
    setSaving(false);
    if (!result.ok) {
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02ClassroomsSaved"));
    onClose();
    onSaved();
  }

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent
        closeLabel={t("modalClose")}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
      >
        <form noValidate onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>
              {course === "new"
                ? t("m02ClassroomsCreate")
                : t("m02ClassroomsEdit")}
            </DialogTitle>
          </DialogHeader>
          <FormField
            label={t("m02ClassroomsName")}
            error={nameProblem}
            show={submitted || name !== initialName}
            counter={{ value: name.trim().length, max: M02_LIMITS.nameMax }}
          >
            {(props) => (
              <Input
                {...props}
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </FormField>
          <FormField
            label={t("m02ClassroomsDescription")}
            error={descriptionProblem}
            counter={{
              value: description.trim().length,
              max: M02_LIMITS.descriptionMax,
            }}
          >
            {(props) => (
              <Textarea
                {...props}
                rows={4}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
            )}
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={onClose}
            >
              {t("m02ClassroomsCancel")}
            </Button>
            <Button
              type="submit"
              className="min-h-11 hover:bg-[var(--primary-hover)]"
              disabled={saving}
            >
              {t("m02ClassroomsSave")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Lưu trữ hoặc khôi phục khóa học tùy trạng thái hiện tại. */
export function CourseArchiveDialog({
  course,
  onClose,
  onDone,
}: {
  course: EditableCourse | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const archiving = course?.status === "ACTIVE";
  const label = archiving
    ? t("m02ClassroomsArchive")
    : t("m02ClassroomsRestore");
  return (
    <ActionDialog
      open={Boolean(course)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={label}
      description={
        archiving
          ? t("m02ClassroomsArchiveConfirm")
          : t("m02ClassroomsRestoreConfirm")
      }
      submitLabel={label}
      reason={false}
      onSubmit={async () => {
        if (!course) return { ok: false, code: "BAD_REQUEST" };
        const result = await apiRequest(
          `/api/m02/courses/${course.id}/${archiving ? "archive" : "restore"}`,
          { method: "POST", body: { expectedVersion: course.version } },
        );
        if (result.ok) onDone();
        return result;
      }}
    />
  );
}

/** Chỉ xóa được khóa học chưa từng có lớp. */
export function CourseDeleteDialog({
  course,
  onClose,
  onDone,
}: {
  course: EditableCourse | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  return (
    <ActionDialog
      open={Boolean(course)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("m02ClassroomsDeleteCourse")}
      description={t("m02ClassroomsDeleteCourseConfirm")}
      submitLabel={t("m02ClassroomsDeleteCourse")}
      destructive
      reason={false}
      onSubmit={async () => {
        if (!course) return { ok: false, code: "BAD_REQUEST" };
        const result = await apiRequest(`/api/m02/courses/${course.id}`, {
          method: "DELETE",
          body: { expectedVersion: course.version },
        });
        if (result.ok) onDone();
        return result;
      }}
    />
  );
}

/** Menu "⋯" cho một khóa học. */
export function CourseActions({
  course,
  onEdit,
  onToggleArchive,
  onDelete,
}: {
  course: EditableCourse;
  onEdit: () => void;
  onToggleArchive: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations();
  const active = course.status === "ACTIVE";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative z-10 size-11"
            aria-label={t("m02ClassroomsMoreActions", { name: course.name })}
          />
        }
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {active && (
          <DropdownMenuItem onClick={onEdit}>
            <Pencil aria-hidden />
            {t("m02ClassroomsEdit")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onToggleArchive}>
          {active ? <Archive aria-hidden /> : <ArchiveRestore aria-hidden />}
          {active ? t("m02ClassroomsArchive") : t("m02ClassroomsRestore")}
        </DropdownMenuItem>
        {course.classCount === 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 aria-hidden />
              {t("m02ClassroomsDeleteCourse")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
