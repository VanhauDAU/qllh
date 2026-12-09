"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

export type WorkspaceLimitsTarget = {
  id: string;
  name: string;
  slug: string;
  limits: {
    storageGib: number;
    courseLimit: number;
    classLimit: number;
    studentsPerClass: number;
    activeStudentLimit: number;
    version: number;
  };
};

const GIB = 1024n ** 3n;

/** WS-014/ADMIN-018: Admin ghi đè hạn mức từng workspace; không xóa dữ liệu. */
export function WorkspaceLimitsAction({
  workspace,
}: {
  workspace: WorkspaceLimitsTarget;
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const fields = [
    { name: "storageGib", label: t("limitStorageGib"), max: 10240 },
    { name: "courseLimit", label: t("limitCourses"), max: 1000 },
    { name: "classLimit", label: t("limitClasses"), max: 500 },
    { name: "studentsPerClass", label: t("limitStudentsPerClass"), max: 1000 },
    { name: "activeStudentLimit", label: t("limitActiveStudents"), max: 5000 },
  ] as const;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal />
        {t("workspaceLimitsEdit")}
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        size="wide"
        title={t("workspaceLimitsTitle", { name: workspace.name })}
        description={t("workspaceLimitsDesc")}
        submitLabel={t("workspaceLimitsSave")}
        onSubmit={(form) => {
          const gib = String(form.get("storageGib") ?? "");
          return apiRequest("/api/m01/admin/quotas", {
            method: "PATCH",
            body: {
              workspaceId: workspace.id,
              storageBytes: /^\d+$/.test(gib)
                ? (BigInt(gib) * GIB).toString()
                : gib,
              courseLimit: form.get("courseLimit"),
              classLimit: form.get("classLimit"),
              studentsPerClass: form.get("studentsPerClass"),
              activeStudentLimit: form.get("activeStudentLimit"),
              expectedVersion: workspace.limits.version,
              reason: form.get("reason"),
            },
          });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((field) => (
            <Field key={field.name}>
              <FieldLabel htmlFor={`${workspace.id}-${field.name}`}>
                {field.label}
              </FieldLabel>
              <Input
                id={`${workspace.id}-${field.name}`}
                name={field.name}
                type="number"
                inputMode="numeric"
                min={field.name === "storageGib" ? 0 : 1}
                max={field.max}
                step={1}
                defaultValue={workspace.limits[field.name]}
                required
              />
            </Field>
          ))}
        </div>
        <FieldDescription>{t("workspaceLimitsHint")}</FieldDescription>
      </ActionDialog>
    </>
  );
}
