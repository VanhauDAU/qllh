"use client";

import { useCallback, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, DialogContent, DialogTitle } from "@qllh/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest } from "@/lib/api-client";
import { SubmissionLoadError, SubmissionSkeleton } from "./submission-loading";
import { targetSubmissionPath, type TargetSubmission } from "./submissions-api";
import { teacherDueIso } from "./teacher-due";
import { useAssignmentResource } from "./use-assignment-resource";

type Props = {
  targetId: string;
  studentName: string;
  timeZone: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
};

export function ResubmitDialog({
  targetId,
  studentName,
  timeZone,
  open,
  onOpenChange,
  onDone,
}: Props) {
  const t = useTranslations();
  const uid = useId();
  const [dateError, setDateError] = useState(false);
  const path = targetSubmissionPath(targetId);
  const load = useCallback(
    () =>
      open
        ? apiRequest<TargetSubmission>(`${path}/submission`)
        : Promise.resolve({ ok: false, code: "" } as const),
    [open, path],
  );
  const { state, refresh } = useAssignmentResource(load);
  if (!open) return null;
  const request = state?.ok ? state.data.resubmits[0] : undefined;
  if (!state?.ok)
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent closeLabel={t("modalClose")}>
          <DialogTitle>{t("m05SubmissionsTeacherRequest")}</DialogTitle>
          {state?.code ? (
            <SubmissionLoadError code={state.code} onRetry={refresh} />
          ) : (
            <SubmissionSkeleton />
          )}
        </DialogContent>
      </Dialog>
    );

  const title = request
    ? "m05SubmissionsTeacherCancel"
    : "m05SubmissionsTeacherRequest";
  return (
    <ActionDialog
      open
      onOpenChange={(next) => {
        setDateError(false);
        onOpenChange(next);
      }}
      title={t(title)}
      submitLabel={t(title)}
      reason={false}
      description={t(
        request
          ? "m05SubmissionsTeacherCancelDetail"
          : "m05SubmissionsTeacherRequestDetail",
        { student: studentName },
      )}
      onSubmit={async (form) => {
        let result;
        if (request) {
          result = await apiRequest(`${path}/resubmit/cancel`, {
            method: "POST",
            body: { resubmitRequestId: request.id },
          });
        } else {
          const dueAt = teacherDueIso(form.get("dueAt"), timeZone);
          if (dueAt === undefined) {
            setDateError(true);
            return { ok: false, code: "HANDLED" };
          }
          result = await apiRequest(`${path}/resubmit`, {
            method: "POST",
            body: { dueAt, reason: form.get("reason") },
          });
        }
        if (result.ok) onDone();
        else if (
          result.code === "RESUBMIT_NOT_OPEN" ||
          result.code === "RESUBMIT_EXISTS"
        )
          void refresh();
        return result;
      }}
    >
      {request ? null : (
        <>
          <Field>
            <FieldLabel htmlFor={`${uid}-due`}>
              {t("m05SubmissionsTeacherResubmitDue", { zone: timeZone })}
            </FieldLabel>
            <Input
              id={`${uid}-due`}
              type="datetime-local"
              name="dueAt"
              className="min-h-11 text-base!"
              aria-describedby={`${uid}-hint`}
            />
            <FieldDescription id={`${uid}-hint`}>
              {t("m05SubmissionsTeacherDueOptional")}
            </FieldDescription>
            {dateError ? (
              <p role="alert" className="text-sm text-destructive">
                {t("m05SubmissionsTeacherDueInvalid")}
              </p>
            ) : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-reason`}>
              {t("m05SubmissionsTeacherReason")}
            </FieldLabel>
            <Textarea
              id={`${uid}-reason`}
              name="reason"
              rows={3}
              maxLength={1000}
              required
              className="text-base!"
            />
          </Field>
        </>
      )}
    </ActionDialog>
  );
}
