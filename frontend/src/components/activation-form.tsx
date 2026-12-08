"use client";

import { useState } from "react";
import { Button, Input } from "@qllh/ui";

export type ActivationLabels = {
  token: string;
  tokenPlaceholder: string;
  phone: string;
  phonePlaceholder: string;
  password: string;
  passwordHint: string;
  language: string;
  timezone: string;
  activate: string;
  done: string;
  error: string;
};

export function ActivationForm({
  token,
  endpoint = "/api/m01/activate",
  labels,
}: {
  token: string;
  endpoint?: string;
  labels: ActivationLabels;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string>();
  const [success, setSuccess] = useState(false);

  async function submit(formData: FormData) {
    setPending(true);
    setMessage(undefined);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: String(formData.get("token") ?? token).trim(),
        password: formData.get("password"),
        phone: formData.get("phone"),
        locale: formData.get("locale"),
        timezone: formData.get("timezone"),
      }),
    });
    const data = (await response.json()) as {
      error?: { code?: string };
    };
    if (!response.ok) {
      setMessage(data.error?.code ?? labels.error);
    } else {
      setSuccess(true);
      setMessage(labels.done);
    }
    setPending(false);
  }

  return (
    <form className="form" action={submit}>
      <label className="field">
        <span>{labels.token}</span>
        <Input
          name="token"
          defaultValue={token}
          placeholder={labels.tokenPlaceholder}
          required
        />
      </label>

      <label className="field">
        <span>{labels.phone}</span>
        <Input
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder={labels.phonePlaceholder}
          required
        />
      </label>

      <label className="field">
        <span>{labels.password}</span>
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
        />
        <span className="field-hint">{labels.passwordHint}</span>
      </label>

      <div className="field-grid-2">
        <label className="field">
          <span>{labels.language}</span>
          <select className="input" name="locale" defaultValue="vi">
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
            <option value="zh-CN">简体中文</option>
          </select>
        </label>

        <label className="field">
          <span>{labels.timezone}</span>
          <Input name="timezone" defaultValue="Asia/Ho_Chi_Minh" required />
        </label>
      </div>

      {message ? (
        <p
          className={`alert ${success ? "alert-success" : "alert-error"}`}
          role={success ? "status" : "alert"}
        >
          {message}
        </p>
      ) : null}

      <Button disabled={pending || success} type="submit">
        {labels.activate}
      </Button>
    </form>
  );
}
