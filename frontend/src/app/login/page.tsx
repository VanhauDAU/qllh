import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Brand, HeroArt } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { getTheme } from "@/lib/theme";
import { Input, Button } from "@qllh/ui";
export default async function Login() {
  const t = await getTranslations();
  return (
    <main className="auth-page">
      <section className="auth-story">
        <Brand label={t("brand")} />
        <div className="auth-story-content">
          <span className="eyebrow">{t("eyebrow")}</span>
          <h1>{t("greeting")}</h1>
          <p>{t("intro")}</p>
          <HeroArt />
        </div>
        <footer className="muted">{t("note")}</footer>
      </section>
      <section className="auth-panel">
        <Preferences initialTheme={await getTheme()} />
        <div className="auth-form">
          <span className="badge rose">{t("preview")}</span>
          <h2 style={{ marginTop: 18 }}>{t("login")}</h2>
          <p className="muted">{t("scaffoldNote")}</p>
          <div className="form">
            <label className="field">
              {t("email")}
              <Input type="email" autoComplete="email" />
            </label>
            <label className="field">
              {t("password")}
              <Input type="password" autoComplete="current-password" />
            </label>
            <Button disabled>{t("login")}</Button>
            <Link className="button button-ghost" href="/">
              ← {t("back")}
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
