import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { Mascot, type MascotState } from "@/features/mascot";
import { getTheme } from "@/lib/theme";

export async function AuthShell({
  children,
  login = false,
  mascot = login ? "welcome" : undefined,
}: {
  children: React.ReactNode;
  login?: boolean;
  /** Pinky trang trí đầu thẻ; mặc định chào (welcome) ở trang đăng nhập. */
  mascot?: MascotState;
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
        <section
          className="auth-card"
          data-mascot-area={mascot ? "" : undefined}
        >
          {mascot ? (
            <div className="auth-mascot">
              <Mascot state={mascot} size="md" interactive />
            </div>
          ) : null}
          {children}
        </section>
        <footer className="auth-footer">{t("note")}</footer>
      </main>
    </div>
  );
}
