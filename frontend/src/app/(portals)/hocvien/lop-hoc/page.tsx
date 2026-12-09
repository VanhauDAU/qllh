import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { MyClassesScreen } from "@/features/m02/admissions/student/student-screens";

export default function StudentPage() {
  return (
    <PortalFrame portal="student">
      <MyClassesScreen />
    </PortalFrame>
  );
}
