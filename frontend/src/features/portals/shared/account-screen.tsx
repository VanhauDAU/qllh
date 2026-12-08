"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";
import { SecurityScreen } from "./security-screen";

type Profile = {
  name: string;
  email: string;
  phoneE164: string | null;
  status: string;
  profile: {
    chineseName: string | null;
    birthDate: string | null;
    bio: string | null;
    locale: "vi" | "en" | "zh-CN";
    timezone: string;
    theme: "LIGHT" | "DARK" | "SYSTEM";
  } | null;
};
type Session = {
  id: string;
  device: string;
  browser: string;
  operatingSystem: string;
  lastActivityAt: string;
};

export function AccountScreen() {
  const t = useTranslations();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const [profileResult, sessionsResult] = await Promise.all([
      fetch("/api/m01/profile"),
      fetch("/api/m01/sessions"),
    ]);
    if (profileResult.ok) setProfile((await profileResult.json()).data);
    if (sessionsResult.ok) setSessions((await sessionsResult.json()).data);
    if (!profileResult.ok || !sessionsResult.ok) setMessage(t("error"));
    setLoading(false);
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(formData: FormData) {
    setPending(true);
    setMessage("");
    const body = {
      name: String(formData.get("name") ?? ""),
      phoneE164: String(formData.get("phoneE164") ?? ""),
      chineseName: String(formData.get("chineseName") ?? "") || null,
      birthDate: String(formData.get("birthDate") ?? "") || null,
      bio: String(formData.get("bio") ?? "") || null,
      locale: String(formData.get("locale") ?? "vi"),
      timezone: String(formData.get("timezone") ?? "Asia/Ho_Chi_Minh"),
      theme: String(formData.get("theme") ?? "SYSTEM"),
    };
    const response = await fetch("/api/m01/profile", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    if (response.ok) void load();
    setPending(false);
  }

  async function revoke(sessionId: string) {
    setPending(true);
    const response = await fetch("/api/m01/sessions", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (response.ok) void load();
    else setMessage(t("error"));
    setPending(false);
  }

  async function deletion(method: "POST" | "DELETE") {
    if (method === "POST" && !window.confirm(t("accountConfirmDelete"))) return;
    setPending(true);
    const response = await fetch("/api/m01/account/deletion", {
      method,
      headers:
        method === "POST" ? { "content-type": "application/json" } : undefined,
      body: method === "POST" ? JSON.stringify({}) : undefined,
    });
    if (response.ok) void load();
    else setMessage(t("error"));
    setPending(false);
  }

  return (
    <>
      <header className="portal-page-heading">
        <h1>{t("navAccount")}</h1>
        <p>{t("dashboardIntro")}</p>
      </header>
      {message ? (
        <p className="alert" role="status">
          {message}
        </p>
      ) : null}
      {loading ? <p className="portal-muted">{t("formSaving")}</p> : null}
      {profile ? (
        <div className="portal-stack">
          <nav className="portal-actions" aria-label={t("navAccount")}>
            <a href="#account-profile">{t("profileTitle")}</a>
            <a href="#account-security">{t("securityTitle")}</a>
            <a href="#account-devices">{t("accountDevices")}</a>
            <a href="#account-linked">{t("linkedAccounts")}</a>
            <a href="#account-privacy">{t("accountPrivacy")}</a>
          </nav>
          <section className="portal-panel portal-form" id="account-profile">
            <h2>{t("profileTitle")}</h2>
            <form className="form" action={save}>
              <label className="field">
                <span>{t("name")}</span>
                <Input
                  name="name"
                  defaultValue={profile.name}
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
              <label className="field">
                <span>{t("email")}</span>
                <Input value={profile.email} readOnly />
              </label>
              <label className="field">
                <span>{t("phone")}</span>
                <Input
                  name="phoneE164"
                  defaultValue={profile.phoneE164 ?? ""}
                  required
                />
              </label>
              <label className="field">
                <span>{t("profileChineseName")}</span>
                <Input
                  name="chineseName"
                  defaultValue={profile.profile?.chineseName ?? ""}
                  maxLength={50}
                />
              </label>
              <label className="field">
                <span>{t("profileBirthDate")}</span>
                <Input
                  name="birthDate"
                  type="date"
                  defaultValue={profile.profile?.birthDate?.slice(0, 10) ?? ""}
                />
              </label>
              <label className="field">
                <span>{t("profileBio")}</span>
                <textarea
                  className="input"
                  name="bio"
                  defaultValue={profile.profile?.bio ?? ""}
                  maxLength={2000}
                  rows={4}
                />
              </label>
              <div className="field-grid-2">
                <label className="field">
                  <span>{t("language")}</span>
                  <select
                    className="input"
                    name="locale"
                    defaultValue={profile.profile?.locale ?? "vi"}
                  >
                    <option value="vi">Tiếng Việt</option>
                    <option value="en">English</option>
                    <option value="zh-CN">简体中文</option>
                  </select>
                </label>
                <label className="field">
                  <span>{t("timezone")}</span>
                  <Input
                    name="timezone"
                    defaultValue={
                      profile.profile?.timezone ?? "Asia/Ho_Chi_Minh"
                    }
                    required
                  />
                </label>
              </div>
              <label className="field">
                <span>{t("theme")}</span>
                <select
                  className="input"
                  name="theme"
                  defaultValue={profile.profile?.theme ?? "SYSTEM"}
                >
                  <option value="SYSTEM">{t("system")}</option>
                  <option value="LIGHT">{t("light")}</option>
                  <option value="DARK">{t("dark")}</option>
                </select>
              </label>
              <Button disabled={pending} type="submit">
                {pending ? t("formSaving") : t("profileSave")}
              </Button>
            </form>
          </section>
          <SecurityScreen />
          <section className="portal-panel portal-form" id="account-devices">
            <h2>{t("accountDevices")}</h2>
            {sessions.length === 0 ? (
              <p>{t("accountNoDevices")}</p>
            ) : (
              <ul className="portal-list">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <div>
                      <strong>{session.device}</strong>
                      <p className="portal-muted">
                        {session.browser} · {session.operatingSystem}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      disabled={pending}
                      onClick={() => void revoke(session.id)}
                    >
                      {t("accountSessionRevoke")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="portal-panel portal-form" id="account-privacy">
            <h2>{t("accountPrivacy")}</h2>
            <div className="portal-actions">
              <a
                className="button button-secondary"
                href="/api/m01/account/export"
              >
                {t("accountExport")}
              </a>
              <Button
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  void deletion(
                    profile.status === "DELETION_PENDING" ? "DELETE" : "POST",
                  )
                }
              >
                {profile.status === "DELETION_PENDING"
                  ? t("accountCancelDelete")
                  : t("accountDelete")}
              </Button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
