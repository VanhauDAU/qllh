import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import {
  CalendarDays,
  ClipboardCheck,
  MessageSquareText,
  UserRoundX,
} from "lucide-react";
import { getStudentActor } from "@qllh/backend/m02";
import { getMemberClass } from "@qllh/services";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import { PageHeader } from "@/features/portals/shared/page-header";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import {
  MemberAbsencesSection,
  MemberAttendanceSection,
} from "../attendance/member-attendance-section";
import { MemberScheduleSection } from "../schedule/member-schedule-section";
import { MemberRequestsSection } from "../students/member-requests-section";

const TABS = [
  { id: "lich-hoc", icon: CalendarDays, label: "m03StudentClassTabSchedule" },
  {
    id: "chuyen-can",
    icon: ClipboardCheck,
    label: "m03StudentClassTabAttendance",
  },
  { id: "bao-vang", icon: UserRoundX, label: "m03StudentClassTabAbsences" },
  {
    id: "yeu-cau",
    icon: MessageSquareText,
    label: "m03StudentClassTabRequests",
  },
] as const;

/**
 * Khung chi tiết lớp của học viên (M03, phần nền): đầu trang + tab một mục
 * đích. Nội dung từng tab do phần tương ứng cắm vào (features/m03/README.md).
 */
export async function StudentClassScreen({
  membershipId,
  tab,
}: {
  membershipId: string;
  tab?: string;
}) {
  const t = await getTranslations();
  const actor = await getStudentActor(await headers());
  const info = await getMemberClass(actor, membershipId);
  if (!info) notFound();
  const tabs = TABS.map((item) => ({ ...item, label: t(item.label) }));
  const active = pickTab(tabs, tab);
  const props = { classId: info.classId, membershipId: info.membershipId };
  return (
    <>
      <PageHeader
        title={info.className}
        description={`${info.workspaceName} · ${info.courseName} · ${info.classCode}`}
        actions={<AdmissionBadge kind="Membership" status={info.status} />}
      />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m03StudentClassTitle")}
        variant="pills"
      />
      {active === "lich-hoc" && <MemberScheduleSection {...props} />}
      {active === "chuyen-can" && <MemberAttendanceSection {...props} />}
      {active === "bao-vang" && <MemberAbsencesSection {...props} />}
      {active === "yeu-cau" && <MemberRequestsSection {...props} />}
    </>
  );
}
