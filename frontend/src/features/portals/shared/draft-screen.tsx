"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui";

type Draft = {
  introduction: string | null;
  experience: string | null;
  credentials: string[];
  specialties: string[];
  teachingLanguages: string[];
  publicContact: { email: boolean; phone: boolean; social: boolean };
};

export function DraftScreen() {
  const t = useTranslations();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/m01/public-profile-draft");
    if (response.ok)
      setDraft(
        (await response.json()).data ?? {
          introduction: "",
          experience: "",
          credentials: [],
          specialties: [],
          teachingLanguages: [],
          publicContact: { email: false, phone: false, social: false },
        },
      );
    else setMessage(t("error"));
  }, [t]);
  useEffect(() => {
    void load();
  }, [load]);
  async function save(formData: FormData) {
    setPending(true);
    if (!draft) return;
    const next: Draft = {
      ...draft,
      introduction: String(formData.get("introduction") ?? ""),
      experience: String(formData.get("experience") ?? ""),
    };
    const response = await fetch("/api/m01/public-profile-draft", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(next),
    });
    setMessage(response.ok ? t("profileSaved") : t("error"));
    if (response.ok) setDraft(next);
    setPending(false);
  }
  return (
    <>
      <header className="portal-page-heading">
        <h1>{t("navPublicProfile")}</h1>
        <p>{t("draftNotPublished")}</p>
      </header>
      {draft ? (
        <div className="portal-stack">
          <section className="portal-panel portal-form">
            <form className="form" action={save}>
              <label className="field">
                <span>{t("draftIntro")}</span>
                <textarea
                  className="input"
                  name="introduction"
                  defaultValue={draft.introduction ?? ""}
                  maxLength={2000}
                  rows={5}
                />
              </label>
              <label className="field">
                <span>{t("draftExperience")}</span>
                <textarea
                  className="input"
                  name="experience"
                  defaultValue={draft.experience ?? ""}
                  maxLength={5000}
                  rows={7}
                />
              </label>
              <Button type="submit" disabled={pending}>
                {pending ? t("formSaving") : t("draftSave")}
              </Button>
              {message ? (
                <p className="alert" role="status">
                  {message}
                </p>
              ) : null}
            </form>
          </section>
          <section className="portal-panel portal-form">
            <h2>{t("draftPreview")}</h2>
            <p>{draft.introduction}</p>
            <p className="portal-muted">{draft.experience}</p>
          </section>
        </div>
      ) : (
        <p className="portal-muted">{t("formSaving")}</p>
      )}
    </>
  );
}
