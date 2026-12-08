"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button, Input, Modal } from "@qllh/ui";
import { Plus } from "lucide-react";

export function TeacherRequestForm({
  mode,
  embedded = false,
}: {
  mode: "provision" | "referral";
  embedded?: boolean;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(formData: FormData) {
    setPending(true);
    setMessage("");
    const body: Record<string, string> = {
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
      phoneE164: String(formData.get("phoneE164") ?? ""),
      workspaceName: String(formData.get("workspaceName") ?? ""),
    };
    if (mode === "provision")
      body.workspaceSlug = String(formData.get("workspaceSlug") ?? "");
    const response = await fetch(
      mode === "provision" ? "/api/m01/admin/teachers" : "/api/m01/referrals",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    setMessage(response.ok ? t("teacherCreated") : t("error"));
    setPending(false);
    if (response.ok) router.refresh();
  }
  return (
    <section
      className={embedded ? "portal-form-embedded" : "portal-panel portal-form"}
    >
      {!embedded ? (
        <h2>
          {mode === "provision" ? t("teacherProvision") : t("teacherRefer")}
        </h2>
      ) : null}
      <form className="form" action={submit}>
        <label className="field">
          <span>{t("name")}</span>
          <Input name="name" minLength={2} maxLength={100} required />
        </label>
        <label className="field">
          <span>{t("email")}</span>
          <Input name="email" type="email" required />
        </label>
        <label className="field">
          <span>{t("phone")}</span>
          <Input name="phoneE164" type="tel" required />
        </label>
        <label className="field">
          <span>{t("workspaceName")}</span>
          <Input name="workspaceName" minLength={2} maxLength={100} required />
        </label>
        {mode === "provision" ? (
          <label className="field">
            <span>{t("workspaceSlug")}</span>
            <Input name="workspaceSlug" minLength={3} maxLength={50} required />
          </label>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending
            ? t("formSaving")
            : mode === "provision"
              ? t("teacherProvision")
              : t("teacherRefer")}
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

export function TeacherCreateDialog() {
  const t = useTranslations();
  return (
    <Modal
      title={t("teacherProvision")}
      closeLabel={t("modalClose")}
      trigger={
        <Button type="button">
          <Plus size={18} aria-hidden />
          {t("teacherCreate")}
        </Button>
      }
    >
      <TeacherRequestForm mode="provision" embedded />
    </Modal>
  );
}
