import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { Theme } from "@qllh/domain";
import { getPortalAccess } from "@qllh/backend/portals/access";
import {
  portalPathForRole,
  portalPaths,
  portalRoles,
  type PortalKey,
} from "../paths";
import { PortalShell, type PortalNavGroup } from "./portal-shell";

const navigation = {
  admin: [
    {
      title: "navGroupManagement",
      items: [
        ["/admin", "navOverview", "dashboard"],
        ["/admin/teachers", "navTeachers", "teachers"],
        ["/admin/referrals", "navInvitations", "invitations"],
        ["/admin/accounts", "navAccounts", "accounts"],
        ["/admin/workspaces", "navWorkspaces", "workspace"],
      ],
    },
    {
      title: "navGroupOperations",
      items: [
        ["/admin/storage", "navStorage", "storage"],
        ["/admin/email", "navEmail", "email"],
        ["/admin/support", "navSupport", "support"],
        ["/admin/audit", "navAudit", "audit"],
      ],
    },
    {
      title: "navGroupSystem",
      items: [
        ["/admin/settings", "navSettings", "settings"],
        ["/admin/maintenance", "navMaintenance", "maintenance"],
        ["/admin/health", "navHealth", "health"],
      ],
    },
    {
      title: "navGroupPersonal",
      items: [["/admin/account", "navMyProfile", "profile"]],
    },
  ],
  teacher: [
    {
      title: "navGroupManagement",
      items: [
        ["/giaovien", "navOverview", "dashboard"],
        ["/giaovien/workspace", "navWorkspace", "workspace"],
        ["/giaovien/referrals", "navInvitations", "invitations"],
        ["/giaovien/public-profile", "navPublicProfile", "profile"],
      ],
    },
    {
      title: "navGroupPersonal",
      items: [
        ["/giaovien/account", "navAccount", "accounts"],
        ["/giaovien/support", "navSupport", "support"],
      ],
    },
  ],
  student: [
    {
      title: "navGroupPersonal",
      items: [
        ["/hocvien", "navOverview", "dashboard"],
        ["/hocvien/account", "navAccount", "accounts"],
        ["/hocvien/support", "navSupport", "support"],
      ],
    },
  ],
} as const;

export async function PortalFrame({
  portal,
  children,
}: {
  portal: PortalKey;
  children: React.ReactNode;
}) {
  const access = await getPortalAccess(await headers(), portalRoles[portal]);
  if (access.kind === "guest") redirect(portalPaths[portal]);
  if (access.kind === "other-portal") redirect(portalPathForRole(access.role));
  if (access.kind === "two-factor-setup") redirect("/admin/two-factor/setup");
  const t = await getTranslations();
  const title = {
    admin: t("portalAdmin"),
    teacher: t("portalTeacher"),
    student: t("portalStudent"),
  }[portal];
  const themeValue = (await cookies()).get("theme")?.value;
  const initialTheme: Theme =
    themeValue === "light" || themeValue === "dark" ? themeValue : "system";
  const groups: PortalNavGroup[] = navigation[portal].map((group) => ({
    title: t(group.title),
    items: group.items.map(([href, key, icon]) => ({
      href,
      label: t(key),
      icon,
    })),
  }));
  return (
    <PortalShell
      portal={portal}
      title={title}
      brandLabel={t("brand")}
      groups={groups}
      initialTheme={initialTheme}
      logoutLabel={t("logout")}
      menuLabel={t("navMenu")}
    >
      {children}
    </PortalShell>
  );
}
