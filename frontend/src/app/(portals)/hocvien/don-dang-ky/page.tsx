import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { MyApplicationsScreen } from "@/features/m02/admissions/student/student-screens";

export default function StudentPage() {
  return (
    <PortalFrame portal="student">
      <MyApplicationsScreen />
    </PortalFrame>
  );
}
