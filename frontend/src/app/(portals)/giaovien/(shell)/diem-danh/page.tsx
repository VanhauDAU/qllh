import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { TeacherAttendanceScreen } from "@/features/m03/attendance/teacher-attendance-screen";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("m03AttendanceTitle");
export default function AttendancePage() {
  return (
    <PortalGuard portal="teacher">
      <TeacherAttendanceScreen />
    </PortalGuard>
  );
}
