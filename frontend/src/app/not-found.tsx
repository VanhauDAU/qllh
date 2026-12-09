import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AuthShell } from "@/components/auth-shell";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("notFoundTitle");

export default async function NotFound() {
  const t = await getTranslations();

  return (
    <AuthShell mascot="thinking">
      <div className="auth-card-header">
        <span className="badge">404</span>
        <h1>{t("notFoundTitle")}</h1>
        <p>{t("notFoundDesc")}</p>
      </div>
      <div className="form">
        <Link className="button button-primary" href="/">
          {t("backHome")}
        </Link>
      </div>
    </AuthShell>
  );
}
