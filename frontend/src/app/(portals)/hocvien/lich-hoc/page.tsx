import { PortalFrame } from "@/features/portals/layout/portal-frame";
import { PageHeader } from "@/features/portals/shared/page-header";
import { StudentScheduleScreen } from "@/features/m03/schedule/member-schedule-section";
import { getTranslations } from "next-intl/server";
import { titleFrom } from "@/lib/page-metadata";

export const generateMetadata = titleFrom("navStudySchedule");

export default async function StudentSchedulePage() {
  const t = await getTranslations();
  return (
    <PortalFrame portal="student">
      <PageHeader
        title={t("navStudySchedule")}
        description={t("m03ScheduleStudentHint")}
      />
      <StudentScheduleScreen />
    </PortalFrame>
  );
}
