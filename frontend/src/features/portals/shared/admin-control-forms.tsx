"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";

const settingKeys = [
  "workspace.default_storage_bytes",
  "workspace.default_course_limit",
  "workspace.default_class_limit",
  "workspace.default_student_limit",
  "ui.default_page_size",
  "auth.activation_hours",
] as const;

export function SettingForm({
  versions,
}: {
  versions: Record<string, number>;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function save(formData: FormData) {
    setPending(true);
    const key = String(formData.get("key"));
    const response = await fetch("/api/m01/admin/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        key,
        value: formData.get("value"),
        reason: formData.get("reason"),
        expectedVersion: versions[key],
      }),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    setPending(false);
    if (response.ok) router.refresh();
  }
  return (
    <section className="portal-panel portal-form">
      <h2>{t("settingSave")}</h2>
      <form className="form" action={save}>
        <label className="field">
          <span>{t("settingKey")}</span>
          <select name="key" className="input">
            {settingKeys.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t("settingValue")}</span>
          <Input name="value" required />
        </label>
        <label className="field">
          <span>{t("settingReason")}</span>
          <Input name="reason" minLength={3} maxLength={1000} required />
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? t("formSaving") : t("settingSave")}
        </Button>
        {message ? (
          <p className="alert" role="status">
            {message}
          </p>
        ) : null}
      </form>
    </section>
  );
}

export function MaintenanceForm({
  version,
  mode,
}: {
  version: number;
  mode: "OFF" | "READ_ONLY" | "BLOCK_ALL";
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function save(formData: FormData) {
    setPending(true);
    const response = await fetch("/api/m01/admin/maintenance", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        mode: formData.get("mode"),
        reason: formData.get("reason"),
        expectedVersion: version,
      }),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    setPending(false);
    if (response.ok) router.refresh();
  }
  return (
    <section className="portal-panel portal-form">
      <h2>{t("navMaintenance")}</h2>
      <form className="form" action={save}>
        <label className="field">
          <span>{t("maintenanceMode")}</span>
          <select className="input" name="mode" defaultValue={mode}>
            <option value="OFF">OFF</option>
            <option value="READ_ONLY">READ_ONLY</option>
            <option value="BLOCK_ALL">BLOCK_ALL</option>
          </select>
        </label>
        <label className="field">
          <span>{t("settingReason")}</span>
          <Input name="reason" minLength={3} maxLength={1000} required />
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? t("formSaving") : t("maintenanceSave")}
        </Button>
        {message ? (
          <p className="alert" role="status">
            {message}
          </p>
        ) : null}
      </form>
    </section>
  );
}
