import { notFound } from "next/navigation";
import type { MessageKey } from "@qllh/i18n";
import type { PortalKey } from "../paths";
import { PortalFrame } from "../layout/portal-frame";
import { AdminSection } from "../admin/admin-section";
import type { SearchParams } from "../admin/types";
import { TeacherReferralsScreen } from "../teacher/referrals-screen";
import { AccountScreen } from "../account/account-screen";
import { WorkspaceScreen } from "../teacher/workspace-screen";
import { SupportScreen } from "./support-screen";
import { DraftScreen } from "./draft-screen";

const sectionKeys = {
  admin: {
    teachers: "navTeachers",
    referrals: "navInvitations",
    accounts: "navAccounts",
    workspaces: "navWorkspaces",
    settings: "navSettings",
    holidays: "navHolidays",
    storage: "navStorage",
    email: "navEmail",
    audit: "navAudit",
    support: "navSupportRequests",
    maintenance: "navMaintenance",
    health: "navHealth",
    account: "navMyProfile",
  },
  teacher: {
    workspace: "navWorkspace",
    referrals: "navReferTeacher",
    "public-profile": "navPublicProfile",
    account: "navAccount",
    support: "navSupport",
  },
  student: { account: "navAccount", support: "navSupport" },
} as const satisfies Record<PortalKey, Record<string, MessageKey>>;

/** Khóa tiêu đề của mục; dùng chung cho tiêu đề tab (`generateMetadata`). */
export function portalSectionTitleKey(portal: PortalKey, section: string) {
  return (sectionKeys[portal] as Record<string, MessageKey | undefined>)[
    section
  ];
}

export async function PortalSection({
  portal,
  section,
  query = {},
}: {
  portal: PortalKey;
  section: string;
  query?: SearchParams;
}) {
  if (!portalSectionTitleKey(portal, section)) notFound();
  return (
    <PortalFrame portal={portal}>
      {section === "account" ? (
        <AccountScreen tab={query.tab} />
      ) : portal === "admin" ? (
        <AdminSection section={section} params={query} />
      ) : section === "support" ? (
        <SupportScreen />
      ) : section === "workspace" && portal === "teacher" ? (
        <WorkspaceScreen tab={query.tab} />
      ) : section === "public-profile" && portal === "teacher" ? (
        <DraftScreen />
      ) : section === "referrals" && portal === "teacher" ? (
        <TeacherReferralsScreen />
      ) : (
        notFound()
      )}
    </PortalFrame>
  );
}
