import { PortalGuard } from "@/features/portals/layout/portal-frame";
import { LessonAttendanceScreen } from "@/features/m03/attendance/lesson-attendance-screen";
import { titleFrom } from "@/lib/page-metadata";
export const generateMetadata = titleFrom("m03AttendanceLesson");
export default async function LessonAttendancePage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;
  return (
    <PortalGuard portal="teacher">
      <LessonAttendanceScreen lessonId={lessonId} />
    </PortalGuard>
  );
}
