"use client";
import { useTranslations } from "next-intl";
export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations();
  return (
    <main className="empty">
      <h1>{t("error")}</h1>
      <button className="button button-primary" onClick={reset}>
        {t("back")}
      </button>
    </main>
  );
}
