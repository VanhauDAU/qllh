"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, UserRound } from "lucide-react";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { PasswordInput } from "@/components/password-input";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { submitForm } from "@/lib/form-submit";

export type FirstLoginInitial = {
  name: string;
  email: string;
  phoneE164: string | null;
  chineseName: string | null;
  locale: string;
  timezone: string;
};

/**
 * Lần đăng nhập đầu của tài khoản do giáo viên cấp (ADR 0009): đặt mật khẩu
 * riêng và kiểm tra hồ sơ trong một màn, xong thì vào "Lớp của tôi".
 */
export function FirstLoginForm({ initial }: { initial: FirstLoginInitial }) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [pending, setPending] = useState(false);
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
        name: String(form.get("name") ?? "").trim(),
        chineseName: String(form.get("chineseName") ?? "").trim() || null,
        phoneE164: String(form.get("phone") ?? "").trim(),
        locale: String(form.get("locale") ?? "vi"),
        timezone: String(form.get("timezone") ?? "").trim(),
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
    <form className="form" onSubmit={submitForm(submit)}>
      <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{t("m02AccountsSignedInAs", { email: initial.email })}</span>
        <button
          type="button"
          className="text-link"
          onClick={async () => {
            await authClient.signOut();
            window.location.assign("/login");
          }}
        >
          {t("logout")}
        </button>
      </p>
      {/* Gợi ý cho trình quản lý mật khẩu: lưu mật khẩu mới cho đúng email. */}
      <input
        type="email"
        name="username"
        autoComplete="username"
        value={initial.email}
        readOnly
        hidden
      />

      <fieldset className="grid gap-3">
        <legend className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <KeyRound aria-hidden className="size-4 text-primary" />
          {t("m02AccountsSectionPassword")}
        </legend>
        <label className="field">
          <span>{t("m02AccountsNewPassword")}</span>
          <PasswordInput
            name="newPassword"
            autoComplete="new-password"
            minLength={12}
            maxLength={24}
            required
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
          />
          {mismatch ? (
            <span className="field-hint text-destructive" role="alert">
              {t("passwordMismatch")}
            </span>
          ) : null}
        </label>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 flex items-center gap-2 text-sm font-semibold">
          <UserRound aria-hidden className="size-4 text-primary" />
          {t("m02AccountsSectionProfile")}
        </legend>
        <div className="field-grid-2">
          <label className="field">
            <span>{t("name")}</span>
            <Input
              name="name"
              autoComplete="name"
              defaultValue={initial.name}
              minLength={2}
              maxLength={100}
              required
            />
          </label>
          <label className="field">
            <span>{t("profileChineseName")}</span>
            <Input
              name="chineseName"
              defaultValue={initial.chineseName ?? ""}
              maxLength={50}
            />
          </label>
        </div>
        <label className="field">
          <span>{t("phone")}</span>
          <Input
            name="phone"
            type="tel"
            autoComplete="tel"
            placeholder={t("phonePlaceholder")}
            defaultValue={initial.phoneE164 ?? ""}
            required
          />
        </label>
        <div className="field-grid-2">
          <label className="field">
            <span>{t("language")}</span>
            <select
              className="input"
              name="locale"
              defaultValue={initial.locale}
            >
              <option value="vi">Tiếng Việt</option>
              <option value="en">English</option>
              <option value="zh-CN">简体中文</option>
            </select>
          </label>
          <label className="field">
            <span>{t("timezone")}</span>
            <Input name="timezone" defaultValue={initial.timezone} required />
          </label>
        </div>
      </fieldset>

      <Button disabled={pending} type="submit">
        {pending ? t("formSaving") : t("m02AccountsFirstLoginSubmit")}
      </Button>
    </form>
  );
}
