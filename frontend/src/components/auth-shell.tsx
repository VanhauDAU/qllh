import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { getTheme } from "@/lib/theme";

export async function AuthShell({
  children,
  login = false,
}: {
  children: React.ReactNode;
  login?: boolean;
}) {
  const [t, theme] = await Promise.all([getTranslations(), getTheme()]);

  return (
    <div className={`auth-shell${login ? " auth-shell-login" : ""}`}>
      <header className="auth-header">
        <div className="auth-header-inner">
          <Brand label={t("brand")} />
          <Preferences initialTheme={theme} />
        </div>
      </header>
      <main className="auth-main">
        <section className="auth-card">{children}</section>
        <footer className="auth-footer">{t("note")}</footer>
      </main>
    </div>
  );
}
