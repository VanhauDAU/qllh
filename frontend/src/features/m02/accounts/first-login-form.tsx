"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { PasswordInput } from "@/components/password-input";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/form-submit";
import { useSubmitGuard } from "@/lib/use-submit-guard";

/**
 * Lần đăng nhập đầu của tài khoản do giáo viên cấp (ADR 0009): đặt mật khẩu
 * riêng và số điện thoại (bắt buộc cho tài khoản hoạt động) rồi vào "Lớp của
 * tôi"; hồ sơ khác bổ sung sau ở trang hồ sơ.
 */
export function FirstLoginForm({
  email,
  phoneE164,
}: {
  email: string;
  phoneE164: string | null;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
  const submitGuard = useSubmitGuard(pending);
  const [mismatch, setMismatch] = useState(false);

  async function submit(form: FormData) {
    const newPassword = String(form.get("newPassword") ?? "");
    if (newPassword !== String(form.get("confirmPassword") ?? "")) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    setPending(true);
    const result = await apiRequest("/api/m02/me/first-login", {
      body: {
        newPassword,
        phoneE164: String(form.get("phone") ?? "").trim(),
      },
    });
    if (!result.ok) {
      setPending(false);
      toast.error(errorText(result.code));
      return;
    }
    toast.success(t("m02AccountsFirstLoginDone"));
    // Tải lại toàn trang để layout cổng đọc phiên đã hết cờ đổi mật khẩu.
    window.location.assign("/hocvien/lop-hoc");
  }

  return (
    <form className="form" method="post" onSubmit={submitForm(submit)}>
      {/* Gợi ý cho trình quản lý mật khẩu: lưu mật khẩu mới cho đúng email. */}
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={email}
        readOnly
        hidden
      />
      <label className="field">
        <span>{t("m02AccountsNewPassword")}</span>
        <PasswordInput
          name="newPassword"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
          autoFocus
        />
        <span className="field-hint">{t("m02AccountsPasswordHint")}</span>
      </label>
      <label className="field">
        <span>{t("confirmPassword")}</span>
        <PasswordInput
          name="confirmPassword"
          autoComplete="new-password"
          minLength={12}
          maxLength={24}
          required
          aria-invalid={mismatch || undefined}
          onChange={() => mismatch && setMismatch(false)}
        />
        {mismatch ? (
          <span className="field-hint text-destructive" role="alert">
            {t("passwordMismatch")}
          </span>
        ) : null}
      </label>
      <label className="field">
        <span>{t("phone")}</span>
        <Input
          name="phone"
          type="tel"
          autoComplete="tel"
          placeholder={t("phonePlaceholder")}
          defaultValue={phoneE164 ?? ""}
          required
        />
      </label>

      <Button {...submitGuard} type="submit">
        {pending ? t("formSaving") : t("m02AccountsFirstLoginSubmit")}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {t("m02AccountsSignedInAs", { email })}{" "}
        <button
          type="button"
          className="text-link"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign("/login");
          }}
        >
          {t("m02AccountsNotYou")}
        </button>
      </p>
    </form>
  );
}
