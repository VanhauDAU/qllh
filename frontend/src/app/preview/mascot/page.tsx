import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Preferences } from "@/components/preferences";
import { getTheme } from "@/lib/theme";
import { MascotGallery } from "./gallery";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("mascot.preview.title");

export default async function MascotPreview() {
  const t = await getTranslations();
  return (
    <main className="content mascot-gallery-page">
      <header className="topbar">
        <span className="badge rose">{t("mascot.preview.badge")}</span>
        <div className="toolbar">
          <Preferences initialTheme={await getTheme()} />
          <Link className="button button-ghost" href="/">
            ← {t("mascot.action.home")}
          </Link>
        </div>
      </header>
      <h1>{t("mascot.preview.title")}</h1>
      <p className="muted">{t("mascot.preview.desc")}</p>
      <MascotGallery />
    </main>
  );
}
