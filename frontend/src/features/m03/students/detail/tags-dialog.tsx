"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import type { Student } from "./types";

/** Sửa toàn bộ nhãn của một học viên (thay thế danh sách, tối đa 10 nhãn). */
export function TagsDialog({
  student,
  onClose,
  onDone,
}: {
  student: Student;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const id = useId();
  return (
    <ActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t("m03StudentsEditTagsTitle", { name: student.name })}
      description={t("m03StudentsEditTagsHint")}
      submitLabel={t("m03StudentsSaveTags")}
      reason={false}
      successText={t("m03StudentsTagged")}
      onSubmit={async (form) => {
        const labels = [
          ...new Set(
            String(form.get("labels") ?? "")
              .split(",")
              .map((value) => value.trim())
              .filter(Boolean),
          ),
        ];
        const result = await apiRequest(
          `/api/m03/students/${student.id}/tags`,
          {
            method: "PUT",
            body: { labels },
          },
        );
        if (result.ok) onDone();
        return result;
      }}
    >
      <Field>
        <FieldLabel htmlFor={id}>{t("m03StudentsTags")}</FieldLabel>
        <Input
          id={id}
          name="labels"
          autoFocus
          defaultValue={student.tags.map((tag) => tag.label).join(", ")}
          placeholder={t("m03StudentsTagPlaceholder")}
        />
        <FieldDescription>{t("m03StudentsTagFieldHint")}</FieldDescription>
      </Field>
    </ActionDialog>
  );
}
