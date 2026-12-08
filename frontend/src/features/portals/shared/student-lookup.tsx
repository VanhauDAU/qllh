"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";

type Student = { email: string; status: string; id: string };
export function StudentLookup() {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [student, setStudent] = useState<Student | null>(null);
  async function lookup(formData: FormData) {
    setPending(true);
    setStudent(null);
    const response = await fetch("/api/m01/admin/student-lookup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: formData.get("email"),
        reason: formData.get("reason"),
      }),
    });
    if (response.ok) {
      setStudent((await response.json()).data);
      setMessage("");
    } else setMessage(t("error"));
    setPending(false);
  }
  return (
    <section className="portal-panel portal-form">
      <h2>{t("studentLookup")}</h2>
      <p className="portal-muted">{t("studentLookupHint")}</p>
      <form className="form" action={lookup}>
        <label className="field">
          <span>{t("email")}</span>
          <Input name="email" type="email" required />
        </label>
        <label className="field">
          <span>{t("settingReason")}</span>
          <Input name="reason" minLength={3} maxLength={1000} required />
        </label>
        <Button type="submit" disabled={pending}>
          {t("studentLookupButton")}
        </Button>
      </form>
      {student ? (
        <p role="status">
          {student.email} · {student.status}
        </p>
      ) : null}
      {message ? (
        <p className="alert" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
