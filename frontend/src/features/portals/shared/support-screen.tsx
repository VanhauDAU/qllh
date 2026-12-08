"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";

export function SupportScreen() {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function send(formData: FormData) {
    setPending(true);
    setMessage("");
    const response = await fetch("/api/m01/support", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subject: formData.get("subject"),
        content: formData.get("content"),
        mediaAssetIds: [],
      }),
    });
    setMessage(response.ok ? t("supportSent") : t("error"));
    setPending(false);
  }
  return (
    <>
      <header className="portal-page-heading">
        <h1>{t("navSupport")}</h1>
      </header>
      <section className="portal-panel portal-form">
        <form className="form" action={send}>
          <label className="field">
            <span>{t("supportSubject")}</span>
            <Input name="subject" minLength={3} maxLength={200} required />
          </label>
          <label className="field">
            <span>{t("supportContent")}</span>
            <textarea
              className="input"
              name="content"
              minLength={3}
              maxLength={10000}
              rows={6}
              required
            />
          </label>
          <Button type="submit" disabled={pending}>
            {pending ? t("formSaving") : t("supportSend")}
          </Button>
          {message ? (
            <p className="alert" role="status">
              {message}
            </p>
          ) : null}
        </form>
      </section>
    </>
  );
}
