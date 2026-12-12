"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import { targetSubmissionPath } from "./submissions-api";
import { teacherDueIso } from "./teacher-due";

type Props = {
  assignmentId: string;
  targets: { id: string; studentName: string; dueAt: string | Date | null }[];
  timeZone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
};

export function ExtendDueDialog(props: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const uid = useId();
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [issue, setIssue] = useState<"date" | "targets">();
  const { assignmentId, targets, timeZone, open, onOpenChange, onDone } = props;

  return (
    <ActionDialog
      open={open}
      onOpenChange={(next) => {
        setIssue(undefined);
        setExcluded(new Set());
        onOpenChange(next);
      }}
      title={t("m05SubmissionsExtend")}
      submitLabel={t("m05SubmissionsExtend")}
      description={t("m05SubmissionsExtendDetail", {
        count: targets.filter(({ id }) => !excluded.has(id)).length,
      })}
      reason={false}
      onSubmit={async (form) => {
        const targetIds = form.getAll("target").map(String);
        const dueAt = teacherDueIso(form.get("dueAt"), timeZone);
        if (!targetIds.length || !dueAt) {
          setIssue(!targetIds.length ? "targets" : "date");
          return { ok: false, code: "HANDLED" };
        }
        const result = await apiRequest(
          `${targetSubmissionPath(targetIds[0]!)}/extend`,
          {
            method: "POST",
            body: {
              assignmentId,
              targetIds,
              dueAt,
              reason: form.get("reason"),
            },
          },
        );
        if (result.ok) onDone();
        return result;
      }}
    >
      <ul className="grid max-h-40 gap-1 overflow-y-auto">
        {targets.map((target) => (
          <li key={target.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted">
              <input
                type="checkbox"
                name="target"
                value={target.id}
                checked={!excluded.has(target.id)}
                onChange={(event) => {
                  const next = new Set(excluded);
                  if (event.target.checked) next.delete(target.id);
                  else next.add(target.id);
                  setExcluded(next);
                }}
                className="size-4 shrink-0 accent-primary"
              />
              <span className="grid min-w-0">
                <span className="text-sm font-medium wrap-anywhere">
                  {target.studentName}
                </span>
                <span className="text-xs text-muted-foreground">
                  {target.dueAt
                    ? t("m05SubmissionsTeacherCurrentDue", {
                        time: formatDateTime(target.dueAt, locale, timeZone),
                      })
                    : t("m05NoDue")}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <Field>
        <FieldLabel htmlFor={`${uid}-due`}>
          {t("m05SubmissionsTeacherDue", { zone: timeZone })}
        </FieldLabel>
        <Input
          id={`${uid}-due`}
          type="datetime-local"
          name="dueAt"
          required
          className="min-h-11 text-base!"
        />
      </Field>
      <Field>
        <FieldLabel htmlFor={`${uid}-reason`}>
          {t("m05SubmissionsTeacherReason")}
        </FieldLabel>
        <Textarea
          id={`${uid}-reason`}
          name="reason"
          rows={2}
          maxLength={1000}
          className="text-base!"
        />
      </Field>
      {issue ? (
        <p role="alert" className="text-sm text-destructive">
          {t(
            issue === "date"
              ? "m05SubmissionsTeacherDueInvalid"
              : "m05SubmissionsTeacherSelectFirst",
          )}
        </p>
      ) : null}
    </ActionDialog>
  );
}
