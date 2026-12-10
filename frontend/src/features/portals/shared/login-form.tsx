"use client";

import Link from "next/link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { formatDateTime } from "@/lib/format";
import { submitForm } from "@/lib/form-submit";
import { DeviceIcon, useDeviceLabel, type DeviceSummary } from "./device-label";
import { PasswordInput } from "@/components/password-input";

export type LoginLabels = {
  heading: string;
  description: string;
  email: string;
  emailPlaceholder: string;
  password: string;
  login: string;
  remember: string;
  orContinueWith: string;
  google: string;
  error: string;
  devices: string;
  revoke: string;
  forgotPassword: string;
  footerPrompt: string;
  footerLinkText: string;
};

/** Trang `/` tự chuyển vào cổng theo vai trò của tài khoản vừa đăng nhập. */
const AFTER_SIGN_IN = "/";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Credentials = { email: string; password: string; rememberMe: boolean };
type SessionChoice = DeviceSummary & {
  id: string;
  lastActivityAt: string;
};

export function LoginForm({
  labels,
  initialError,
}: {
  labels: LoginLabels;
  /** Lỗi trả về từ lần đăng nhập Google trước (đã dịch). */
  initialError?: string;
}) {
  const errorText = useErrorText();
  const t = useTranslations();
  const locale = useLocale();
  const deviceLabel = useDeviceLabel();
  // Chưa đăng nhập nên chưa biết múi giờ tài khoản; dùng múi giờ thiết bị.
  const lastActive = (value: string) =>
    t("sessionLastActive", {
      date: formatDateTime(
        value,
        locale,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      ),
    });
  const [pending, setPending] = useState(false);
  const [credentials, setCredentials] = useState<Credentials>();
  const [challenge, setChallenge] = useState<string>();
  const [sessions, setSessions] = useState<SessionChoice[]>([]);
  const [googleError, setGoogleError] = useState(initialError);

  async function signIn(value: Credentials) {
    const result = await authClient.signIn.email({
      ...value,
      callbackURL: AFTER_SIGN_IN,
    });
    if (!result.error) {
      if (
        result.data &&
        "twoFactorRedirect" in result.data &&
        result.data.twoFactorRedirect
      )
        return;
      window.location.assign(AFTER_SIGN_IN);
      return;
    }
    if (result.error.code === "SESSION_LIMIT_REACHED") {
      const response = await fetch("/api/m01/session-limit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(value),
      });
      const payload = (await response.json()) as {
        data?: { challenge: string; sessions: SessionChoice[] };
        error?: { code?: string };
      };
      if (response.ok && payload.data) {
        setChallenge(payload.data.challenge);
        setSessions(payload.data.sessions);
        return;
      }
      toast.error(
        payload.error?.code ? errorText(payload.error.code) : labels.error,
      );
      return;
    }
    toast.error(errorText(result.error.code, result.error.status));
  }

  async function submit(formData: FormData) {
    setPending(true);
    setGoogleError(undefined);
    const value = {
      email: String(formData.get("email") ?? ""),
      password: String(formData.get("password") ?? ""),
      rememberMe: formData.get("remember") === "on",
    };
    setCredentials(value);
    await signIn(value);
    setPending(false);
  }

  async function revoke(sessionId: string) {
    if (!challenge || !credentials) return;
    setPending(true);
    const response = await fetch("/api/m01/session-limit", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ challenge, sessionId }),
    });
    if (response.ok) {
      setSessions([]);
      setChallenge(undefined);
      await signIn(credentials);
    } else {
      toast.error(labels.error);
    }
    setPending(false);
  }

  async function google(email: string) {
    setPending(true);
    setGoogleError(undefined);
    // Google chỉ đăng nhập vào tài khoản có đúng email Google đó; gợi ý sẵn
    // email đã nhập để người dùng chọn đúng tài khoản Google.
    const loginHint = EMAIL_PATTERN.test(email.trim())
      ? email.trim()
      : undefined;
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: AFTER_SIGN_IN,
      errorCallbackURL: "/login",
      loginHint,
    });
    if (result?.error) {
      toast.error(errorText(result.error.code, result.error.status));
      setPending(false);
    }
  }

  return (
    <div className="login-panel">
      <div className="auth-card-header login-heading">
        <div>
          <h1>{labels.heading}</h1>
          <p>{labels.description}</p>
        </div>
        <span className="lesson-seal" aria-hidden="true">
          学
        </span>
      </div>

      <form className="form login-form" onSubmit={submitForm(submit)}>
        {googleError ? (
          <p className="alert alert-error" role="alert">
            {googleError}
          </p>
        ) : null}

        <label className="field">
          <span>{labels.email}</span>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            placeholder={labels.emailPlaceholder}
            required
          />
        </label>

        <div className="field">
          <span className="field-label-row">
            <label htmlFor="login-password">{labels.password}</label>
            <Link className="text-link text-sm" href="/forgot-password">
              {labels.forgotPassword}
            </Link>
          </span>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            minLength={12}
            maxLength={24}
            required
          />
        </div>

        <label className="check-field">
          <input name="remember" type="checkbox" defaultChecked />
          <span>{labels.remember}</span>
        </label>

        {sessions.length > 0 ? (
          <div className="device-list">
            <p className="alert alert-info" role="status">
              {labels.devices}
            </p>
            {sessions.map((session) => (
              <div className="device-row" key={session.id}>
                <DeviceIcon device={session.device} />
                <div className="device-row-text">
                  <strong>{deviceLabel(session)}</strong>
                  <small>{lastActive(session.lastActivityAt)}</small>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => revoke(session.id)}
                >
                  {labels.revoke}
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        <Button disabled={pending} type="submit">
          {labels.login}
        </Button>

        <div className="divider">{labels.orContinueWith}</div>
        <Button
          disabled={pending}
          type="button"
          variant="secondary"
          onClick={(event) => {
            const email = event.currentTarget.form?.elements.namedItem("email");
            void google(email instanceof HTMLInputElement ? email.value : "");
          }}
        >
          {labels.google}
        </Button>
      </form>

      <div className="auth-links">
        <div className="auth-link-row">
          <span>{labels.footerPrompt}</span>
          <Link className="text-link" href="/giaovien/activate">
            {labels.footerLinkText}
          </Link>
        </div>
      </div>
    </div>
  );
}
