"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { authClient } from "@/lib/auth-client";

/** Bước 1: nhận link đặt lại; luôn báo cùng một câu để không lộ email tồn tại. */
export function ForgotPasswordForm({ backHref }: { backHref: string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(formData: FormData) {
    setPending(true);
    setError("");
    const result = await authClient.requestPasswordReset({
      email: String(formData.get("email") ?? ""),
      redirectTo: "/reset-password",
    });
    setPending(false);
    if (result.error && result.error.status === 429)
      setError(t("err_RATE_LIMITED"));
    else setSent(true);
  }
  return sent ? (
    <div className="form">
      <p className="alert alert-info" role="status">
        {t("forgotPasswordSent")}
      </p>
      <Link className="text-link" href={backHref}>
        {t("backToLogin")}
      </Link>
    </div>
  ) : (
    <form className="form" action={submit}>
      <label className="field">
        <span>{t("email")}</span>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          placeholder={t("emailPlaceholder")}
          required
        />
      </label>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("formSaving") : t("forgotPasswordSend")}
      </Button>
    </form>
  );
}

/** Bước 2: đặt mật khẩu mới từ token trong email (hết hạn sau 30 phút). */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  async function submit(formData: FormData) {
    const password = String(formData.get("password") ?? "");
    if (password !== String(formData.get("confirm") ?? "")) {
      setError(t("passwordMismatch"));
      return;
    }
    setPending(true);
    setError("");
    const result = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    setPending(false);
    if (result.error)
      setError(
        result.error.code === "INVALID_TOKEN"
          ? t("err_TOKEN_INVALID_OR_EXPIRED")
          : result.error.message ===
              "Password does not meet the security policy"
            ? t("passwordWeak")
            : t("error"),
      );
    else setDone(true);
  }
  if (!token)
    return (
      <p className="alert alert-error" role="alert">
        {t("err_TOKEN_INVALID_OR_EXPIRED")}
      </p>
    );
  return done ? (
    <div className="form">
      <p className="alert alert-info" role="status">
        {t("resetPasswordDone")}
      </p>
      <Link className="text-link" href="/">
        {t("backToLogin")}
      </Link>
    </div>
  ) : (
    <form className="form" action={submit}>
      <label className="field">
        <span className="field-label-row">
          <span>{t("securityNewPassword")}</span>
          <span className="field-hint">{t("passwordHint")}</span>
        </span>
        <Input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
        />
      </label>
      <label className="field">
        <span>{t("confirmPassword")}</span>
        <Input
          name="confirm"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
        />
      </label>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? t("formSaving") : t("resetPasswordSave")}
      </Button>
    </form>
  );
}

/** Người dùng đồng ý đổi vai trò từ link email (ADMIN-014). */
export function RoleChangeConsentForm({ token }: { token: string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState("");
  async function accept() {
    setPending(true);
    setError("");
    const response = await fetch("/api/m01/role-change/consent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const json = (await response.json().catch(() => null)) as {
      data?: { role: string };
      error?: { code: string };
    } | null;
    setPending(false);
    if (response.ok && json?.data) setDone(json.data.role);
    else {
      const key = `err_${json?.error?.code ?? ""}`;
      setError(t.has(key) ? t(key) : t("error"));
    }
  }
  if (done)
    return (
      <div className="form">
        <p className="alert alert-info" role="status">
          {t("roleChangeDone")}
        </p>
        <Link
          className="text-link"
          href={done === "TEACHER" ? "/giaovien" : "/hocvien"}
        >
          {t("backToLogin")}
        </Link>
      </div>
    );
  return (
    <div className="form">
      <p>{t("roleChangeConsentBody")}</p>
      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        disabled={pending || !token}
        onClick={() => void accept()}
      >
        {pending ? t("formSaving") : t("roleChangeAccept")}
      </Button>
    </div>
  );
}
