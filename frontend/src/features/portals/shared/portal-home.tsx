import Link from "next/link";
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { getM01Actor } from "@qllh/backend/m01";
import { DomainError } from "@qllh/domain";
import {
  getAdminDashboard,
  getOwnProfile,
  getTeacherWorkspace,
} from "@qllh/services";
import { formatBytes } from "@/lib/format";
import { type PortalKey } from "../paths";
import { Mascot } from "@/features/mascot";

export async function PortalHome({ portal }: { portal: PortalKey }) {
  const t = await getTranslations();
  const locale = await getLocale();
  const actor = await getM01Actor(await headers());
  const heading = {
    admin: t("portalAdmin"),
    teacher: t("portalTeacher"),
    student: t("portalStudent"),
  }[portal];
  if (portal === "admin") {
    const dashboard = await getAdminDashboard(actor);
    const users = dashboard.users.reduce(
      (sum, group) => sum + group._count._all,
      0,
    );
    const workspaces = dashboard.workspaces.reduce(
      (sum, group) => sum + group._count._all,
      0,
    );
    return (
      <>
        <header className="portal-page-heading">
          <h1>{heading}</h1>
          <p>{t("dashboardIntro")}</p>
        </header>
        <div className="portal-grid">
          <Metric label={t("dashboardUsers")} value={users} />
          <Metric label={t("dashboardWorkspaces")} value={workspaces} />
          <Metric
            label={t("dashboardOutbox")}
            value={dashboard.outboxPending}
          />
        </div>
      </>
    );
  }
  if (portal === "teacher") {
    let workspace;
    try {
      workspace = await getTeacherWorkspace(actor);
    } catch (error) {
      if (
        !(error instanceof DomainError) ||
        error.code !== "WORKSPACE_NOT_FOUND"
      )
        throw error;
      return (
        <>
          <header className="portal-page-heading">
            <h1>{heading}</h1>
          </header>
          <section className="portal-panel portal-form">
            <h2>{t("workspaceMissingTitle")}</h2>
            <p className="portal-muted">{t("workspaceMissingDesc")}</p>
            <Link className="button button-primary" href="/giaovien/support">
              {t("navSupport")}
            </Link>
          </section>
        </>
      );
    }
    return (
      <>
        <header className="portal-page-heading portal-heading-mascot">
          <div>
            <h1>{workspace?.name ?? heading}</h1>
            <p>{t("dashboardIntro")}</p>
          </div>
          <Mascot state="idle" size="md" interactive />
        </header>
        <div className="portal-grid">
          <Metric
            label={t("dashboardStatus")}
            value={workspace?.status ?? "—"}
          />
          <Metric
            label={t("dashboardStorage")}
            value={
              workspace?.usage?.readyBytes
                ? formatBytes(workspace.usage.readyBytes, locale)
                : "0 GB"
            }
          />
          <section className="portal-panel">
            <h2>{t("dashboardNext")}</h2>
            <Link
              className="button button-secondary"
              href="/giaovien/workspace"
            >
              {t("navWorkspace")}
            </Link>
          </section>
        </div>
      </>
    );
  }
  const profile = await getOwnProfile(actor);
  return (
    <>
      <header className="portal-page-heading portal-heading-mascot">
        <div>
          <h1>{heading}</h1>
          <p>{t("navComingLater")}</p>
        </div>
        <Mascot state="idle" size="md" interactive />
      </header>
      <div className="portal-grid">
        <section className="portal-panel">
          <h2>{t("dashboardProfile")}</h2>
          <p>{profile?.name ?? t("dashboardEmpty")}</p>
          <p className="portal-muted">{profile?.email}</p>
          <Link className="button button-secondary" href="/hocvien/account">
            {t("navAccount")}
          </Link>
        </section>
      </div>
    </>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <section className="portal-panel">
      <h2>{label}</h2>
      <p className="portal-metric">{value}</p>
    </section>
  );
}
