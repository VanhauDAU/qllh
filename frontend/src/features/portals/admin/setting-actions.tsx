"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

const GB = 1000n ** 3n;
const MB = 1000n ** 2n;
const UNIT_BYTES = { gb: GB, mb: MB } as const;

/** ADMIN-017/021: sửa một tham số có kiểm soát; server kiểm tra giới hạn an toàn. */
export function SettingEditAction({
  settingKey,
  label,
  value,
  unit,
  version,
}: {
  settingKey: string;
  label: string;
  value: string;
  unit?: "gb" | "mb";
  version?: number;
}) {
  const t = useTranslations();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const shown = unit ? String(BigInt(value) / UNIT_BYTES[unit]) : value;
  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={t("settingEdit", { name: label })}
        onClick={() => setOpen(true)}
      >
        <Pencil />
      </Button>
      <ActionDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={t("settingEditDesc")}
        submitLabel={t("settingSave")}
        onSubmit={(form) => {
          const raw = String(form.get("value") ?? "").trim();
          return apiRequest("/api/m01/admin/settings", {
            method: "PATCH",
            body: {
              key: settingKey,
              value:
                unit && /^\d+$/.test(raw)
                  ? (BigInt(raw) * UNIT_BYTES[unit]).toString()
                  : raw,
              reason: form.get("reason"),
              expectedVersion: version,
            },
          });
        }}
      >
        <Field>
          <FieldLabel htmlFor={inputId}>
            {t("settingValue")}
            {unit ? ` (${unit.toUpperCase()})` : ""}
          </FieldLabel>
          <Input
            id={inputId}
            name="value"
            type="number"
            inputMode="numeric"
            min={unit === "gb" ? 5 : 1}
            step={1}
            defaultValue={shown}
            className="max-w-40"
            required
          />
          <FieldDescription>{t("settingNewOnlyHint")}</FieldDescription>
        </Field>
      </ActionDialog>
    </>
  );
}
