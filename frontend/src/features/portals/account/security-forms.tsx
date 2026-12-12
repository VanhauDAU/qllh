"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Unlink } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@qllh/ui/components/field";
import { Input } from "@qllh/ui/components/input";
import type { ApiResult } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { useSubmitGuard } from "@/lib/use-submit-guard";
import { toast } from "@qllh/ui/components/sonner";
import { useFormSubmit } from "./form-status";
import { PasswordInput } from "@/components/password-input";

type LinkedAccount = { id: string; providerId: string; accountId: string };

function fromAuth(result: {
  error?: { code?: string; status?: number } | null;
}): ApiResult {
  return result.error
    ? {
        ok: false,
        code: result.error.code ?? `HTTP_${result.error.status ?? 400}`,
      }
    : { ok: true, data: null };
}

/** Đổi mật khẩu; các thiết bị khác bị đăng xuất sau khi đổi. */
export function PasswordForm() {
  const t = useTranslations();
  const id = useId();
  const { pending, run } = useFormSubmit();
  const submitGuard = useSubmitGuard(pending);
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const element = event.currentTarget;
        const form = new FormData(element);
        const newPassword = String(form.get("newPassword") ?? "");
        if (newPassword !== String(form.get("confirmPassword") ?? "")) {
          toast.error(t("passwordMismatch"));
          return;
        }
        void run(
          async () =>
            fromAuth(
              await authClient.changePassword({
                currentPassword: String(form.get("currentPassword") ?? ""),
                newPassword,
                revokeOtherSessions: true,
              }),
            ),
          t("securityPasswordChanged"),
          false,
        ).then((ok) => ok && element.reset());
      }}
    >
      <FieldGroup className="gap-4 p-4">
        <Field>
          <FieldLabel htmlFor={`${id}-current`}>
            {t("securityCurrentPassword")}
          </FieldLabel>
          <PasswordInput
            id={`${id}-current`}
            name="currentPassword"
            autoComplete="current-password"
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-new`}>
            {t("securityNewPassword")}
          </FieldLabel>
          <PasswordInput
            id={`${id}-new`}
            name="newPassword"
            autoComplete="new-password"
            minLength={12}
            maxLength={24}
            required
          />
          <FieldDescription>{t("passwordRule")}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-confirm`}>
            {t("confirmPassword")}
          </FieldLabel>
          <PasswordInput
            id={`${id}-confirm`}
            name="confirmPassword"
            autoComplete="new-password"
            minLength={12}
            maxLength={24}
            required
          />
        </Field>
        <div className="flex justify-end">
          <Button type="submit" {...submitGuard}>
            {t("securityChangePassword")}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

/** Đổi email đăng nhập: chỉ có hiệu lực sau khi xác minh địa chỉ mới. */
export function EmailForm() {
  const t = useTranslations();
  const id = useId();
  const { pending, run } = useFormSubmit();
  const submitGuard = useSubmitGuard(pending);
  return (
    <form
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void run(
          async () =>
            fromAuth(
              await authClient.changeEmail({
                newEmail: String(form.get("newEmail") ?? ""),
              }),
            ),
          t("securityEmailSent"),
          false,
        );
      }}
    >
      <FieldGroup className="gap-4 p-4">
        <Field>
          <FieldLabel htmlFor={`${id}-email`}>
            {t("securityNewEmail")}
          </FieldLabel>
          <Input
            id={`${id}-email`}
            type="email"
            name="newEmail"
            autoComplete="email"
            required
          />
          <FieldDescription>{t("securityEmailHint")}</FieldDescription>
        </Field>
        <div className="flex justify-end">
          <Button type="submit" variant="outline" {...submitGuard}>
            {t("securityChangeEmail")}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

/**
 * Tài khoản đăng nhập liên kết (mật khẩu, Google); luôn giữ ít nhất một.
 * Admin không liên kết được Google vì phải đăng nhập bằng mật khẩu + TOTP.
 */
export function LinkedAccounts({ allowGoogle }: { allowGoogle: boolean }) {
  const t = useTranslations();
  const [accounts, setAccounts] = useState<LinkedAccount[] | null>(null);
  const { pending, run } = useFormSubmit();
  const load = useCallback(async () => {
    const result = await authClient.listAccounts();
    setAccounts(result.data ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const label = (provider: string) =>
    provider === "credential"
      ? t("linkedPassword")
      : provider === "google"
        ? "Google"
        : provider;
  return (
    <div className="grid gap-3 p-4">
      {accounts === null ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {accounts.map((account) => (
            <li
              key={account.id}
              className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
            >
              <span className="font-medium">{label(account.providerId)}</span>
              {accounts.length > 1 && account.providerId !== "credential" ? (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    void run(async () => {
                      const result = fromAuth(
                        await authClient.unlinkAccount({
                          accountId: account.id,
                        }),
                      );
                      await load();
                      return result;
                    }, t("linkedRemoved"))
                  }
                >
                  <Unlink />
                  {t("linkedRemove")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {allowGoogle &&
      accounts &&
      !accounts.some((item) => item.providerId === "google") ? (
        <div>
          <Button
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() =>
              void run(
                async () =>
                  fromAuth(
                    await authClient.linkSocial({
                      provider: "google",
                      callbackURL: window.location.href,
                    }),
                  ),
                t("linkedRedirecting"),
                false,
              )
            }
          >
            <Link2 />
            {t("linkedGoogle")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
