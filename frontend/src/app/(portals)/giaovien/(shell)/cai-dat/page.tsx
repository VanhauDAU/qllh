import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { CenterSettingsScreen } from "@/features/portals/teacher/center-settings/center-settings-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navCenterSettings");

export default function TeacherCenterSettingsPage() {
  return (
    <PortalGuard portal="teacher">
      <CenterSettingsScreen />
    </PortalGuard>
  );
}
