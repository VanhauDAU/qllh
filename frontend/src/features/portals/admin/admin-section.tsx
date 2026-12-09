import { notFound } from "next/navigation";
import { HealthScreen } from "../shared/health-screen";
import { AccountsScreen } from "./accounts-screen";
import { HolidaysScreen } from "./holidays-screen";
import { AuditScreen } from "./audit-screen";
import { EmailScreen } from "./email-screen";
import { MaintenanceScreen } from "./maintenance-screen";
import { ReferralsScreen } from "./referrals-screen";
import { SettingsScreen } from "./settings-screen";
import { StorageScreen } from "./storage-screen";
import { SupportInboxScreen } from "./support-inbox-screen";
import { TeachersScreen } from "./teachers-screen";
import type { SearchParams } from "./types";
import { WorkspacesScreen } from "./workspaces-screen";

/** Mỗi mục menu ADMIN-032 ứng với đúng một màn trong thư mục này. */
export const adminSections = [
  "teachers",
  "referrals",
  "accounts",
  "workspaces",
  "settings",
  "holidays",
  "storage",
  "email",
  "audit",
  "support",
  "maintenance",
  "health",
] as const;

export function AdminSection({
  section,
  params,
}: {
  section: string;
  params: SearchParams;
}) {
  switch (section) {
    case "teachers":
      return <TeachersScreen params={params} />;
    case "referrals":
      return <ReferralsScreen params={params} />;
    case "accounts":
      return <AccountsScreen />;
    case "workspaces":
      return <WorkspacesScreen params={params} />;
    case "settings":
      return <SettingsScreen />;
    case "holidays":
      return <HolidaysScreen />;
    case "storage":
      return <StorageScreen params={params} />;
    case "email":
      return <EmailScreen params={params} />;
    case "audit":
      return <AuditScreen params={params} />;
    case "support":
      return <SupportInboxScreen params={params} />;
    case "maintenance":
      return <MaintenanceScreen />;
    case "health":
      return <HealthScreen />;
    default:
      notFound();
  }
}
