"use client";

import { useTranslations } from "next-intl";
import { EntryLayout } from "@/components/entry-layout";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations();

  return (
    <EntryLayout
      mascot="error"
      labels={{
        brand: t("brand"),
        welcome: t("loginWelcome"),
        slogan: t("loginSlogan"),
        tagline: t("note"),
        privacy: t("privacyFooterLink"),
      }}
    >
      <div className="auth-card-header" role="alert">
        <h1>{t("error")}</h1>
      </div>
      <div className="form">
        <button type="button" className="button button-primary" onClick={reset}>
          {t("retry")}
        </button>
      </div>
    </EntryLayout>
  );
}
