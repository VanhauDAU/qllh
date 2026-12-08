"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@qllh/ui";

type Workspace = {
  id: string;
  name: string;
  slug: string;
  status: string;
  profile: {
    shortDescription: string | null;
    introduction: string | null;
    contactEmail: string | null;
    contactPhone: string | null;
    address: string | null;
    socialLinks: string[];
    brandColor: string | null;
  } | null;
  usage: { readyBytes: string | number } | null;
  limits: { storageBytes: string | number } | null;
};

export function WorkspaceScreen() {
  const t = useTranslations();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/m01/workspace");
    if (response.ok) setWorkspace((await response.json()).data);
    else setMessage(t("error"));
    setLoading(false);
  }, [t]);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(formData: FormData) {
    if (!workspace) return;
    setPending(true);
    const body = {
      workspaceId: workspace.id,
      name: String(formData.get("name") ?? ""),
      shortDescription: String(formData.get("shortDescription") ?? "") || null,
      introduction: String(formData.get("introduction") ?? "") || null,
      contactEmail: String(formData.get("contactEmail") ?? "") || null,
      contactPhone: String(formData.get("contactPhone") ?? "") || null,
      address: String(formData.get("address") ?? "") || null,
      socialLinks: workspace.profile?.socialLinks ?? [],
      brandColor: String(formData.get("brandColor") ?? "") || null,
    };
    const response = await fetch("/api/m01/workspace", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    if (response.ok) void load();
    setPending(false);
  }

  async function changeSlug(formData: FormData) {
    if (!workspace) return;
    setPending(true);
    const response = await fetch("/api/m01/workspace/slug", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workspaceId: workspace.id,
        slug: formData.get("slug"),
      }),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    if (response.ok) void load();
    setPending(false);
  }

  return (
    <>
      <header className="portal-page-heading">
        <h1>{t("navWorkspace")}</h1>
        <p>{t("dashboardIntro")}</p>
      </header>
      {message ? (
        <p className="alert" role="status">
          {message}
        </p>
      ) : null}
      {loading ? <p className="portal-muted">{t("formSaving")}</p> : null}
      {workspace ? (
        <div className="portal-stack">
          <div className="portal-grid">
            <section className="portal-panel">
              <h2>{t("dashboardStatus")}</h2>
              <p>{workspace.status}</p>
            </section>
            <section className="portal-panel">
              <h2>{t("dashboardStorage")}</h2>
              <p>
                {(Number(workspace.usage?.readyBytes ?? 0) / 1024 ** 3).toFixed(
                  2,
                )}{" "}
                GiB
              </p>
            </section>
          </div>
          <section className="portal-panel portal-form">
            <h2>{t("navWorkspace")}</h2>
            <form className="form" action={save}>
              <label className="field">
                <span>{t("workspaceName")}</span>
                <Input
                  name="name"
                  defaultValue={workspace.name}
                  minLength={2}
                  maxLength={100}
                  required
                />
              </label>
              <label className="field">
                <span>{t("workspaceDescription")}</span>
                <Input
                  name="shortDescription"
                  defaultValue={workspace.profile?.shortDescription ?? ""}
                  maxLength={500}
                />
              </label>
              <label className="field">
                <span>{t("workspaceIntroduction")}</span>
                <textarea
                  className="input"
                  name="introduction"
                  defaultValue={workspace.profile?.introduction ?? ""}
                  maxLength={10000}
                  rows={5}
                />
              </label>
              <label className="field">
                <span>{t("workspaceContactEmail")}</span>
                <Input
                  name="contactEmail"
                  type="email"
                  defaultValue={workspace.profile?.contactEmail ?? ""}
                />
              </label>
              <label className="field">
                <span>{t("workspaceContactPhone")}</span>
                <Input
                  name="contactPhone"
                  type="tel"
                  defaultValue={workspace.profile?.contactPhone ?? ""}
                />
              </label>
              <label className="field">
                <span>{t("workspaceAddress")}</span>
                <Input
                  name="address"
                  defaultValue={workspace.profile?.address ?? ""}
                  maxLength={300}
                />
              </label>
              <label className="field">
                <span>{t("workspaceBrandColor")}</span>
                <Input
                  name="brandColor"
                  type="color"
                  defaultValue={workspace.profile?.brandColor ?? "#2c5b4e"}
                />
              </label>
              <Button type="submit" disabled={pending}>
                {pending ? t("formSaving") : t("workspaceSave")}
              </Button>
            </form>
          </section>
          <section className="portal-panel portal-form">
            <h2>{t("workspaceSlug")}</h2>
            <p className="portal-muted">{workspace.slug}</p>
            <form className="form" action={changeSlug}>
              <label className="field">
                <span>{t("workspaceSlug")}</span>
                <Input
                  name="slug"
                  defaultValue={workspace.slug}
                  minLength={3}
                  maxLength={50}
                  pattern="[a-z0-9][a-z0-9-]*[a-z0-9]"
                  required
                />
              </label>
              <Button type="submit" variant="secondary" disabled={pending}>
                {t("workspaceChangeSlug")}
              </Button>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
