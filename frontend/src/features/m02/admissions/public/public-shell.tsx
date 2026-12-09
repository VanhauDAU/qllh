import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { getTheme } from "@/lib/theme";

/** Khung trang công khai M02: cùng header (giao diện + ngôn ngữ) với trang xác thực. */
export async function PublicShell({ children }: { children: React.ReactNode }) {
  const [t, theme] = await Promise.all([getTranslations(), getTheme()]);
  return (
    <div className="auth-shell">
      <header className="auth-header">
        <div className="auth-header-inner">
          <Brand label={t("brand")} />
          <Preferences initialTheme={theme} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-8">{children}</main>
    </div>
  );
}

/** Thẻ nội dung trên trang công khai. */
export function PublicCard({
  title,
  description,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-5 text-card-foreground shadow-xs sm:p-6">
      {title ? (
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      ) : null}
      {description ? (
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      ) : null}
      <div className={title || description ? "mt-5" : undefined}>
        {children}
      </div>
    </section>
  );
}
