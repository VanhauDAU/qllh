"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import type { Member, MemberAction } from "./types";

/** Tạm nghỉ / quay lại / thôi học một lớp: hộp thoại ghi rõ hậu quả. */
export function MemberActionDialog({
  member,
  kind,
  onClose,
  onDone,
}: {
  member: Member;
  kind: MemberAction;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations();
  const dateId = useId();
  const title = {
    pause: "m03StudentsPauseTitle",
    return: "m03StudentsReturnTitle",
    withdraw: "m03StudentsWithdrawTitle",
  } as const;
  const hint = {
    pause: "m03StudentsPauseHint",
    return: "m03StudentsReturnHint",
    withdraw: "m03StudentsWithdrawHint",
  } as const;
  const label = {
    pause: "m03StudentsPause",
    return: "m03StudentsReturn",
    withdraw: "m03StudentsWithdraw",
  } as const;
  return (
    <ActionDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(title[kind], { name: member.className })}
      description={t(hint[kind])}
      submitLabel={t(label[kind])}
      destructive={kind === "withdraw"}
      successText={t("m03StudentsSaved")}
      onSubmit={async (form) => {
        const reason = String(form.get("reason") ?? "");
        const effectiveDate = String(form.get("effectiveDate") ?? "");
        const body =
          kind === "return"
            ? { expectedVersion: member.version, reason }
            : {
                expectedVersion: member.version,
                effectiveDate,
                reason,
                ...(kind === "pause"
                  ? { keepSeat: form.get("keepSeat") === "on" }
                  : { confirmed: true }),
              };
        const result = await apiRequest(
          `/api/m03/memberships/${member.id}/${kind}`,
          { body },
        );
        if (result.ok) onDone();
        return result;
      }}
    >
      {kind !== "return" ? (
        <Field>
          <FieldLabel htmlFor={dateId}>
            {t("m03StudentsEffectiveDate")}
          </FieldLabel>
          <Input
            id={dateId}
            type="date"
            name="effectiveDate"
            required
            defaultValue={new Date().toLocaleDateString("en-CA", {
              timeZone: member.timezone,
            })}
          />
          <FieldDescription>
            {t("m03StudentsEffectiveDateHint", { timezone: member.timezone })}
          </FieldDescription>
        </Field>
      ) : null}
      {kind === "pause" ? (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="keepSeat"
            defaultChecked
            className="mt-0.5 size-4 accent-primary"
          />
          <span>
            <span className="font-medium">{t("m03StudentsKeepSeat")}</span>
            <span className="block text-muted-foreground">
              {t("m03StudentsKeepSeatHint")}
            </span>
          </span>
        </label>
      ) : null}
    </ActionDialog>
  );
}
