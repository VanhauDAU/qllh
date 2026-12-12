"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/form-submit";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { PasswordInput } from "@/components/password-input";

/** Bước 1: nhận link đặt lại; luôn báo cùng một câu để không lộ email tồn tại. */
export function ForgotPasswordForm({ backHref }: { backHref: string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [sent, setSent] = useState(false);
  async function submit(formData: FormData) {
    setPending(true);
    const result = await authClient.requestPasswordReset({
      email: String(formData.get("email") ?? ""),
      redirectTo: "/reset-password",
    });
    setPending(false);
    if (result.error && result.error.status === 429)
      toast.error(t("err_RATE_LIMITED"));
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
    <form className="form" method="post" onSubmit={submitForm(submit)}>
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
      <Button type="submit" {...submitGuard}>
        {pending ? t("formSaving") : t("forgotPasswordSend")}
      </Button>
    </form>
  );
}

/** Bước 2: đặt mật khẩu mới từ token trong email (hết hạn sau 30 phút). */
export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [done, setDone] = useState(false);
  async function submit(formData: FormData) {
    const password = String(formData.get("password") ?? "");
    if (password !== String(formData.get("confirm") ?? "")) {
      toast.error(t("passwordMismatch"));
      return;
    }
    setPending(true);
    const result = await authClient.resetPassword({
      newPassword: password,
      token,
    });
    setPending(false);
    if (result.error)
      toast.error(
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
    <form className="form" method="post" onSubmit={submitForm(submit)}>
      <label className="field">
        <span className="field-label-row">
          <span>{t("securityNewPassword")}</span>
          <span className="field-hint">{t("passwordHint")}</span>
        </span>
        <PasswordInput
          name="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
        />
      </label>
      <label className="field">
        <span>{t("confirmPassword")}</span>
        <PasswordInput
          name="confirm"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
        />
      </label>
      <Button type="submit" {...submitGuard}>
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
  async function accept() {
    setPending(true);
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
      toast.error(t.has(key) ? t(key) : t("error"));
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
