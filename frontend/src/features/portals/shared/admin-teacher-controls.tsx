"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Input, Modal } from "@qllh/ui";

export function AdminTeacherControls({
  userId,
  locks,
  workspace,
}: {
  userId: string;
  locks: { id: string; reason: string }[];
  workspace?: { id: string; storageBytes: string; version: number };
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function request(
    url: string,
    method: string,
    body: Record<string, unknown>,
  ) {
    setPending(true);
    const response = await fetch(url, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    setPending(false);
    if (response.ok) router.refresh();
  }
  async function lock(formData: FormData) {
    if (!window.confirm(t("adminConfirmLock"))) return;
    await request("/api/m01/admin/locks", "POST", {
      userId,
      kind: "ADMIN",
      reason: formData.get("reason"),
    });
  }
  async function quota(formData: FormData) {
    if (!workspace) return;
    const gib = String(formData.get("gib") ?? "");
    if (!/^\d+$/.test(gib)) {
      setMessage(t("error"));
      return;
    }
    await request("/api/m01/admin/quotas", "PATCH", {
      workspaceId: workspace.id,
      storageBytes: (BigInt(gib) * 1024n ** 3n).toString(),
      expectedVersion: workspace.version,
      reason: formData.get("reason"),
    });
  }
  return (
    <Modal
      title={t("teacherManage")}
      closeLabel={t("modalClose")}
      trigger={
        <Button type="button" variant="secondary">
          {t("teacherManage")}
        </Button>
      }
    >
      <div className="portal-review">
        {locks.map((item) => (
          <form
            className="portal-actions"
            key={item.id}
            action={(formData) =>
              void request("/api/m01/admin/locks", "DELETE", {
                lockId: item.id,
                reason: formData.get("reason"),
              })
            }
          >
            <span>{item.reason}</span>
            <label className="field">
              <span>{t("settingReason")}</span>
              <Input name="reason" minLength={3} maxLength={1000} required />
            </label>
            <Button type="submit" variant="secondary" disabled={pending}>
              {t("adminUnlock")}
            </Button>
          </form>
        ))}
        {!locks.length ? (
          <form className="portal-actions" action={lock}>
            <label className="field">
              <span>{t("settingReason")}</span>
              <Input name="reason" minLength={3} maxLength={1000} required />
            </label>
            <Button type="submit" variant="secondary" disabled={pending}>
              {t("adminLock")}
            </Button>
          </form>
        ) : null}
        {workspace ? (
          <form className="portal-actions" action={quota}>
            <label className="field">
              <span>{t("adminQuota")}</span>
              <Input
                name="gib"
                type="number"
                min={0}
                step={1}
                placeholder={`${Number(workspace.storageBytes) / 1024 ** 3} GiB`}
                required
              />
            </label>
            <label className="field">
              <span>{t("settingReason")}</span>
              <Input name="reason" minLength={3} maxLength={1000} required />
            </label>
            <Button type="submit" variant="secondary" disabled={pending}>
              {t("adminQuota")}
            </Button>
          </form>
        ) : null}
        {message ? (
          <p className="alert" role="status">
            {message}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
