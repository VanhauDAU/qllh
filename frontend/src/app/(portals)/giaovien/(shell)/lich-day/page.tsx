import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { TeacherScheduleScreen } from "@/features/m03/schedule/teacher-schedule-screen";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navSchedule");

export default function TeacherSchedulePage() {
  return (
    <PortalGuard portal="teacher">
      <TeacherScheduleScreen />
    </PortalGuard>
  );
}
