import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { StudentScheduleScreen } from "@/features/m03/schedule/member-schedule-section";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navStudySchedule");

export default function StudentSchedulePage() {
  return (
    <PortalFrame portal="student">
      <StudentScheduleScreen />
    </PortalFrame>
  );
}
