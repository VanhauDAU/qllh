"use client";

import Link from "next/link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { portalPaths, type PortalKey } from "@/features/portals/paths";
import { formatDateTime } from "@/lib/format";
import { submitForm } from "@/lib/form-submit";
import { DeviceIcon, useDeviceLabel, type DeviceSummary } from "./device-label";
import { PasswordInput } from "@/components/password-input";

export type PortalLoginLabels = {
  heading: string;
  description: string;
  email: string;
  emailPlaceholder: string;
  password: string;
  passwordHint: string;
  login: string;
  remember: string;
  orContinueWith: string;
  google: string;
  adminTotpNotice: string;
  error: string;
  devices: string;
  revoke: string;
  forgotPassword?: string;
  footerPrompt?: string;
  footerLinkText?: string;
  footerLinkHref?: string;
};

type Credentials = { email: string; password: string; rememberMe: boolean };
type SessionChoice = DeviceSummary & {
  id: string;
  lastActivityAt: string;
};

export function LoginForm({
  portal,
  labels,
}: {
  portal: PortalKey;
  labels: PortalLoginLabels;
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

  async function signIn(value: Credentials) {
    const result = await authClient.signIn.email({
      ...value,
      callbackURL: portalPaths[portal],
    });
    if (!result.error) {
      if (
        result.data &&
        "twoFactorRedirect" in result.data &&
        result.data.twoFactorRedirect
      )
        return;
      window.location.assign(portalPaths[portal]);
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

  async function google() {
    setPending(true);
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: portalPaths[portal],
      errorCallbackURL: `${portalPaths[portal]}?error=google`,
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

        <label className="field">
          <span className="field-label-row">
            <span>{labels.password}</span>
            <span className="field-hint">{labels.passwordHint}</span>
          </span>
          <PasswordInput
            name="password"
            autoComplete="current-password"
            minLength={12}
            maxLength={24}
            required
          />
          {labels.forgotPassword ? (
            <Link
              className="text-link self-end text-sm"
              href={`/forgot-password?portal=${portal}`}
            >
              {labels.forgotPassword}
            </Link>
          ) : null}
        </label>

        <label className="check-field">
          <input name="remember" type="checkbox" defaultChecked />
          <span>{labels.remember}</span>
        </label>

        {portal === "admin" ? (
          <p className="alert alert-info">{labels.adminTotpNotice}</p>
        ) : null}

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

        {portal !== "admin" ? (
          <>
            <div className="divider">{labels.orContinueWith}</div>
            <Button
              disabled={pending}
              type="button"
              variant="secondary"
              onClick={google}
            >
              {labels.google}
            </Button>
          </>
        ) : null}
      </form>

      {labels.footerPrompt ||
      (labels.footerLinkHref && labels.footerLinkText) ? (
        <div className="auth-links">
          <div className="auth-link-row">
            {labels.footerPrompt ? <span>{labels.footerPrompt}</span> : null}
            {labels.footerLinkHref && labels.footerLinkText ? (
              <Link className="text-link" href={labels.footerLinkHref}>
                {labels.footerLinkText}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
