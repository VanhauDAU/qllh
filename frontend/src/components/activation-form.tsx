"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MailCheck } from "lucide-react";
import { Button, Input } from "@qllh/ui";
import { toast } from "@qllh/ui/components/sonner";
import { useErrorText } from "@/lib/api-client";
import { submitForm } from "@/lib/form-submit";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { PasswordInput } from "@/components/password-input";

export type ActivationLabels = {
  token: string;
  tokenPlaceholder: string;
  tokenReady: string;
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
  loginHref,
  labels,
}: {
  token: string;
  endpoint?: string;
  /** Trang đăng nhập của cổng; kích hoạt xong chuyển thẳng tới đây. */
  loginHref: string;
  labels: ActivationLabels;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const errorText = useErrorText();
  const [success, setSuccess] = useState(false);
  const submitGuard = useSubmitGuard(pending || success);

  async function submit(formData: FormData) {
    setPending(true);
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
      toast.error(data.error?.code ? errorText(data.error.code) : labels.error);
    } else {
      setSuccess(true);
      toast.success(labels.done);
      router.replace(loginHref);
      return;
    }
    setPending(false);
  }

  return (
    <form className="form" method="post" onSubmit={submitForm(submit)}>
      {token ? (
        // Mã đến từ link trong email: không bắt người dùng nhìn chuỗi dài.
        <p className="alert alert-info flex items-center gap-2" role="status">
          <MailCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>{labels.tokenReady}</span>
          <input type="hidden" name="token" value={token} />
        </p>
      ) : (
        <label className="field">
          <span>{labels.token}</span>
          <Input
            name="token"
            placeholder={labels.tokenPlaceholder}
            autoComplete="one-time-code"
            spellCheck={false}
            required
          />
        </label>
      )}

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
        <PasswordInput
          name="password"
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

      <Button {...submitGuard} type="submit">
        {labels.activate}
      </Button>
    </form>
  );
}
