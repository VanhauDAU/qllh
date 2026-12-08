"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { authClient } from "@/lib/auth-client";

type LinkedAccount = { id: string; providerId: string; accountId: string };

export function SecurityScreen() {
  const t = useTranslations();
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const result = await authClient.listAccounts();
    if (result.data) setAccounts(result.data);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function password(formData: FormData) {
    setPending(true);
    const result = await authClient.changePassword({
      currentPassword: String(formData.get("currentPassword") ?? ""),
      newPassword: String(formData.get("newPassword") ?? ""),
      revokeOtherSessions: true,
    });
    setMessage(result.error ? t("error") : t("profileSaved"));
    setPending(false);
  }
  async function email(formData: FormData) {
    setPending(true);
    const result = await authClient.changeEmail({
      newEmail: String(formData.get("newEmail") ?? ""),
    });
    setMessage(result.error ? t("error") : t("securityEmailSent"));
    setPending(false);
  }
  async function linkGoogle() {
    setPending(true);
    const result = await authClient.linkSocial({
      provider: "google",
      callbackURL: window.location.href,
    });
    if (result.error) {
      setMessage(t("error"));
      setPending(false);
    }
  }
  async function unlink(accountId: string) {
    setPending(true);
    const result = await authClient.unlinkAccount({ accountId });
    setMessage(result.error ? t("error") : t("profileSaved"));
    if (!result.error) await load();
    setPending(false);
  }
  return (
    <div className="portal-stack">
      <section className="portal-panel portal-form" id="account-security">
        <h2>{t("securityTitle")}</h2>
        <form className="form" action={password}>
          <label className="field">
            <span>{t("securityCurrentPassword")}</span>
            <Input
              type="password"
              name="currentPassword"
              autoComplete="current-password"
              required
            />
          </label>
          <label className="field">
            <span>{t("securityNewPassword")}</span>
            <Input
              type="password"
              name="newPassword"
              autoComplete="new-password"
              minLength={12}
              maxLength={24}
              required
            />
          </label>
          <Button type="submit" disabled={pending}>
            {t("securityChangePassword")}
          </Button>
        </form>
        <form className="form" action={email}>
          <label className="field">
            <span>{t("securityNewEmail")}</span>
            <Input type="email" name="newEmail" required />
          </label>
          <Button type="submit" variant="secondary" disabled={pending}>
            {t("securityChangeEmail")}
          </Button>
        </form>
      </section>
      <section className="portal-panel portal-form" id="account-linked">
        <h2>{t("linkedAccounts")}</h2>
        <ul className="portal-list">
          {accounts.map((account) => (
            <li key={account.id}>
              <span>{account.providerId}</span>
              {accounts.length > 1 ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={pending}
                  onClick={() => void unlink(account.id)}
                >
                  {t("linkedRemove")}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {!accounts.some((account) => account.providerId === "google") ? (
          <Button
            type="button"
            variant="secondary"
            disabled={pending}
            onClick={() => void linkGoogle()}
          >
            {t("linkedGoogle")}
          </Button>
        ) : null}
      </section>
      {message ? (
        <p className="alert" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}
