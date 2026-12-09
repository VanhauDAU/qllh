"use client";

import { useTranslations } from "next-intl";
import { Mascot } from "@/features/mascot";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useTranslations();

  return (
    <div className="auth-shell">
      <main className="auth-main">
        <section className="auth-card">
          <div className="auth-mascot">
            <Mascot state="error" size="md" />
          </div>
          <div className="auth-card-header" role="alert">
            <h1>{t("error")}</h1>
          </div>
          <div className="form">
            <button
              type="button"
              className="button button-primary"
              onClick={reset}
            >
              {t("retry")}
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}
