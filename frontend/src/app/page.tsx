import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  BookOpen,
  GraduationCap,
  Languages,
  LayoutDashboard,
  FolderOpen,
  ArrowUpRight,
  ArrowRight,
} from "lucide-react";
import { Brand, HeroArt } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { getTheme } from "@/lib/theme";
import { Card } from "@qllh/ui";
// UI specimens only. No business data is fetched or persisted.
export default async function Preview() {
  const t = await getTranslations();
  return (
    <>
      <aside className="sidebar">
        <Brand label={t("brand")} />
        <p
          className="sidebar-tagline muted"
          style={{ fontSize: 11, marginTop: 10 }}
        >
          {t("note")}
        </p>
        <div className="sidebar-caption">{t("workspace")}</div>
        <nav className="nav" aria-label={t("workspace")}>
          {[
            { Icon: LayoutDashboard, text: t("overview"), href: "#overview" },
            { Icon: GraduationCap, text: t("classes"), href: "#classes" },
            { Icon: BookOpen, text: t("courses"), href: "#foundation" },
            { Icon: FolderOpen, text: t("materials"), href: "#foundation" },
          ].map(({ Icon, text, href }, i) => (
            <a
              key={text}
              href={href}
              className={`nav-link ${i === 0 ? "active" : ""}`}
            >
              <Icon size={19} aria-hidden="true" />
              {text}
            </a>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="badge rose">{t("preview")}</span>
          <small className="muted">{t("previewNote")}</small>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <span className="breadcrumb">
            {t("workspace")} / {t("overview")}
          </span>
          <div className="toolbar">
            <Preferences initialTheme={await getTheme()} />
            <Link className="button button-secondary" href="/login">
              {t("login")}
            </Link>
          </div>
        </header>
        <main className="content" id="overview">
          <div className="hero">
            <div>
              <span className="eyebrow">{t("eyebrow")}</span>
              <h1>{t("greeting")}</h1>
              <p>{t("teacherIntro")}</p>
              <a className="button button-primary" href="#classes">
                {t("publicClasses")}
                <ArrowRight size={17} aria-hidden="true" />
              </a>
            </div>
            <HeroArt />
          </div>
          <p className="muted" style={{ fontSize: 12 }}>
            <span className="badge rose">{t("preview")}</span>{" "}
            {t("previewNote")}
          </p>
          <div className="stats">
            {[
              { Icon: GraduationCap, n: "02", text: t("classCount") },
              { Icon: BookOpen, n: "01", text: t("courseCount") },
              { Icon: Languages, n: "02", text: t("languages") },
            ].map(({ Icon, n, text }) => (
              <Card key={text} className="stat">
                <span className="stat-icon">
                  <Icon size={23} aria-hidden="true" />
                </span>
                <div>
                  <strong>{n}</strong>
                  <small>{text}</small>
                </div>
              </Card>
            ))}
          </div>
          <section id="classes">
            <div className="section-head">
              <h2>{t("yourClasses")}</h2>
              <span className="badge">{t("preview")}</span>
            </div>
            <div className="class-grid">
              {[t("sampleClass1"), t("sampleClass2")].map((name, i) => (
                <Card className="class-card" key={name}>
                  <div className={`class-art ${i ? "rose" : ""}`}>
                    <span className="badge">HSK {i + 1}</span>
                    <span aria-hidden="true">{i ? "语" : "学"}</span>
                  </div>
                  <div className="class-body">
                    <h3>{name}</h3>
                    <p className="muted">{t("sampleDescription")}</p>
                    <div className="class-footer">
                      <span className="badge rose">{t("preview")}</span>
                      <ArrowUpRight size={19} aria-hidden="true" />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>
          <Card className="next-card" id="foundation">
            <h2 style={{ fontSize: 18 }}>{t("next")}</h2>
            <p className="muted">{t("scaffoldNote")}</p>
            <div className="steps">
              {[t("step1"), t("step2"), t("step3")].map((text, i) => (
                <div key={text} className="step">
                  <span>{i + 1}</span>
                  {text}
                </div>
              ))}
            </div>
          </Card>
        </main>
      </div>
    </>
  );
}
