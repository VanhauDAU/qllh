"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import { apiRequest } from "@/lib/api-client";
import { ActionDialog } from "../shared/action-dialog";

const GIB = 1024n ** 3n;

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
  unit?: "gib";
  version?: number;
}) {
  const t = useTranslations();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const shown = unit === "gib" ? String(BigInt(value) / GIB) : value;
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
                unit === "gib" && /^\d+$/.test(raw)
                  ? (BigInt(raw) * GIB).toString()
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
            {unit === "gib" ? " (GiB)" : ""}
          </FieldLabel>
          <Input
            id={inputId}
            name="value"
            type="number"
            inputMode="numeric"
            min={unit === "gib" ? 5 : 1}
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
