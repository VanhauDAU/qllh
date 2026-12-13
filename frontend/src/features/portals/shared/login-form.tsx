"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { purgeExpiredDraftBackups } from "@/lib/autosave/draft-backup";
import { formatDateTime } from "@/lib/format";
import { submitForm } from "@/lib/form-submit";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { DeviceIcon, useDeviceLabel, type DeviceSummary } from "./device-label";
import { PasswordInput } from "@/components/password-input";
import { GoogleLogo } from "@/components/google-logo";
import { signInWithGoogle } from "./google-sign-in";

export type LoginLabels = {
  heading: string;
  email: string;
  emailPlaceholder: string;
  password: string;
  passwordPlaceholder: string;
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
  activationHref,
}: {
  labels: LoginLabels;
  activationHref: string;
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
  const submitGuard = useSubmitGuard(pending);
  const [credentials, setCredentials] = useState<Credentials>();
  const [challenge, setChallenge] = useState<string>();
  const [sessions, setSessions] = useState<SessionChoice[]>([]);
  const [googleError, setGoogleError] = useState(initialError);

  // Hết phiên thì bản nháp được giữ cho chính người đó đăng nhập lại; chỉ dọn
  // bản đã quá hạn (tài khoản khác vào cổng sẽ xóa phần còn lại).
  useEffect(() => purgeExpiredDraftBackups(), []);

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
    const error = await signInWithGoogle(loginHint);
    if (error) toast.error(errorText(error.code, error.status));
    setPending(false);
  }

  return (
    <div className="login-panel">
      <h1 className="login-title">{labels.heading}</h1>

      <form className="login-form" method="post" onSubmit={submitForm(submit)}>
        {googleError ? (
          <p className="alert alert-error" role="alert">
            {googleError}
          </p>
        ) : null}

        <label className="login-field">
          <span>{labels.email}</span>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            placeholder={labels.emailPlaceholder}
            required
          />
        </label>

        <div className="login-field">
          <label htmlFor="login-password">{labels.password}</label>
          <PasswordInput
            id="login-password"
            name="password"
            autoComplete="current-password"
            placeholder={labels.passwordPlaceholder}
            minLength={12}
            maxLength={24}
            required
          />
        </div>

        <div className="login-options">
          <label className="login-remember">
            <input name="remember" type="checkbox" defaultChecked />
            <span>{labels.remember}</span>
          </label>
          <Link className="login-forgot" href="/forgot-password">
            {labels.forgotPassword}
          </Link>
        </div>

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

        <button className="login-submit" {...submitGuard} type="submit">
          {labels.login}
        </button>

        <div className="login-divider">{labels.orContinueWith}</div>
        <button
          className="login-google"
          disabled={pending}
          type="button"
          onClick={(event) => {
            const email = event.currentTarget.form?.elements.namedItem("email");
            void google(email instanceof HTMLInputElement ? email.value : "");
          }}
        >
          <GoogleLogo />
          {labels.google}
        </button>
      </form>

      <p className="login-switch">
        {labels.footerPrompt}{" "}
        <Link href={activationHref}>{labels.footerLinkText}</Link>
      </p>
    </div>
  );
}
