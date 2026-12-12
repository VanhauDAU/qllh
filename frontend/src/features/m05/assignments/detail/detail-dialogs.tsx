"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { useNow } from "next-intl";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { apiRequest, useErrorText, type ApiResult } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { DueField } from "../due-field";
import { CheckRow } from "../editor/settings-panel";
import { MemberChecklist } from "../editor/member-checklist";
import {
  assignmentApi,
  type AssignmentDetailView,
  type MemberView,
} from "../types";
import { Field, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";

type Props = {
  detail: AssignmentDetailView;
  onOpenChange: (open: boolean) => void;
};

export type DetailAction = "due" | "assign" | "close" | "reopen" | "withdraw";

/** Đổi hạn chung; học viên có hạn riêng giữ nguyên hạn của mình. */
function DueDialog({ detail, onOpenChange }: Props) {
  const t = useTranslations();
  const ids = useId();
  const [dueAt, setDueAt] = useState(detail.dueAt);
  const [allowLate, setAllowLate] = useState(detail.allowLate);
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsChangeDue")}
      description={t("m05AssignmentsChangeDueHint")}
      submitLabel={t("m05AssignmentsChangeDueSubmit")}
      successText={t("m05AssignmentsDueChanged")}
      reason={false}
      onSubmit={(form) =>
        apiRequest(assignmentApi(detail.id, "/due"), {
          method: "PATCH",
          body: {
            expectedVersion: detail.version,
            dueAt,
            allowLate,
            reason: String(form.get("note") ?? ""),
          },
        })
      }
    >
      <DueField
        label={t("m05AssignmentsNewDue")}
        value={dueAt}
        timeZone={detail.class.timezone}
        clearLabel={t("m05AssignmentsDueNoneShort")}
        onChange={setDueAt}
      />
      {dueAt ? (
        <CheckRow
          label={t("m05AssignmentsAllowLate")}
          hint={t("m05AssignmentsAllowLateHint")}
          checked={allowLate}
          onChange={setAllowLate}
        />
      ) : null}
      <Field>
        <FieldLabel htmlFor={`${ids}-note`}>
          {t("m05AssignmentsReasonOptional")}
        </FieldLabel>
        <Input id={`${ids}-note`} name="note" maxLength={1000} />
      </Field>
    </ActionDialog>
  );
}

function ReopenDialog({ detail, onOpenChange }: Props) {
  const t = useTranslations();
  const now = useNow();
  const [dueAt, setDueAt] = useState(() =>
    detail.dueAt && Date.parse(detail.dueAt) > now.getTime()
      ? detail.dueAt
      : null,
  );
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsReopen")}
      description={t("m05AssignmentsReopenHint")}
      submitLabel={t("m05AssignmentsReopen")}
      successText={t("m05AssignmentsReopened")}
      reason={false}
      onSubmit={() =>
        apiRequest(assignmentApi(detail.id, "/reopen"), {
          body: { expectedVersion: detail.version, dueAt },
        })
      }
    >
      <DueField
        label={t("m05AssignmentsNewDue")}
        value={dueAt}
        timeZone={detail.class.timezone}
        clearLabel={t("m05AssignmentsDueNoneShort")}
        onChange={setDueAt}
      />
    </ActionDialog>
  );
}

/** Giao thêm cho từng người; hạn chung đã qua thì bắt buộc có hạn riêng. */
function AssignDialog({ detail, onOpenChange }: Props) {
  const t = useTranslations();
  const errorText = useErrorText();
  const now = useNow();
  const [selected, setSelected] = useState<string[]>([]);
  const [dueAt, setDueAt] = useState<string | null>(null);
  const query = useApiQuery<{ items: MemberView[] }>(
    assignmentApi(detail.id, "/members"),
  );
  const past =
    detail.dueAt !== null && Date.parse(detail.dueAt) <= now.getTime();
  const members = query.data?.items;
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsAssignMore")}
      description={t("m05AssignmentsAssignMoreHint")}
      submitLabel={t("m05AssignmentsAssignSubmit", { count: selected.length })}
      successText={t("m05AssignmentsAssigned")}
      reason={false}
      onSubmit={async () => {
        if (!selected.length)
          return { ok: false, code: "VALIDATION_ERROR" } as ApiResult;
        if (past && !dueAt) return { ok: false, code: "DUE_IN_PAST" };
        return apiRequest(assignmentApi(detail.id, "/targets"), {
          body: { membershipIds: selected, dueAt },
        });
      }}
    >
      {members?.length ? (
        <MemberChecklist
          label={t("m05AssignmentsAssignMore")}
          members={members}
          selected={selected}
          onChange={setSelected}
        />
      ) : (
        <div className="text-sm text-muted-foreground">
          {query.error ? (
            errorText(query.error.code)
          ) : members ? (
            t("m05AssignmentsAllAssigned")
          ) : (
            <Skeleton className="h-32" />
          )}
        </div>
      )}
      {members?.length ? (
        <DueField
          label={t("m05AssignmentsOwnDue")}
          value={dueAt}
          timeZone={detail.class.timezone}
          clearLabel={past ? undefined : t("m05AssignmentsDueSame")}
          hint={past ? t("m05AssignmentsOwnDueRequired") : undefined}
          onChange={setDueAt}
        />
      ) : null}
    </ActionDialog>
  );
}

export function DetailDialog({
  action,
  ...props
}: Props & { action: DetailAction }) {
  const t = useTranslations();
  const { detail, onOpenChange } = props;
  if (action === "due") return <DueDialog {...props} />;
  if (action === "reopen") return <ReopenDialog {...props} />;
  if (action === "assign") return <AssignDialog {...props} />;
  if (action === "close")
    return (
      <ActionDialog
        open
        onOpenChange={onOpenChange}
        title={t("m05AssignmentsClose")}
        description={t("m05AssignmentsCloseHint")}
        submitLabel={t("m05AssignmentsClose")}
        successText={t("m05AssignmentsClosed")}
        reason={false}
        onSubmit={() =>
          apiRequest(assignmentApi(detail.id, "/close"), {
            body: { expectedVersion: detail.version },
          })
        }
      />
    );
  const { assigned, submitted } = detail.counts;
  return (
    <ActionDialog
      open
      onOpenChange={onOpenChange}
      title={t("m05AssignmentsWithdrawTitle")}
      description={t("m05AssignmentsWithdrawHint")}
      submitLabel={t("m05AssignmentsWithdraw")}
      successText={t("m05AssignmentsWithdrawn")}
      destructive
      onSubmit={(form) =>
        apiRequest(assignmentApi(detail.id, "/withdraw"), {
          body: {
            expectedVersion: detail.version,
            reason: String(form.get("reason") ?? ""),
          },
        })
      }
    >
      <ul className="grid gap-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
        <li>
          {t("m05AssignmentsWithdrawMissing", { count: assigned - submitted })}
        </li>
        <li>{t("m05AssignmentsWithdrawSubmitted", { count: submitted })}</li>
        <li className="font-medium text-destructive">
          {t("m05AssignmentsWithdrawFinal")}
        </li>
      </ul>
    </ActionDialog>
  );
}
