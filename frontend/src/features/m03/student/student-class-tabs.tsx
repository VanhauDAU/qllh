"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  CalendarDays,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  MessageSquareText,
  MessageSquareHeart,
  UserRoundX,
} from "lucide-react";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import {
  MemberAbsencesSection,
  MemberAttendanceSection,
} from "../attendance/member-attendance-section";
import { MemberScheduleSection } from "../schedule/member-schedule-section";
import { MemberRequestsSection } from "../students/member-requests-section";
import { StudentFeedbackTab } from "@/features/m04/feedback/student-feedback-tab";
import { StudentDocumentsTab } from "@/features/m04/library/student-documents-tab";
import { StudentClassOverview } from "./student-class-overview";

const TABS = [
  { id: "tong-quan", icon: LayoutDashboard, label: "m02ClassroomsTabOverview" },
  { id: "lich-hoc", icon: CalendarDays, label: "m03StudentClassTabSchedule" },
  {
    id: "chuyen-can",
    icon: ClipboardCheck,
    label: "m03StudentClassTabAttendance",
  },
  { id: "bao-vang", icon: UserRoundX, label: "m03StudentClassTabAbsences" },
  {
    id: "nhan-xet",
    icon: MessageSquareHeart,
    label: "m02ClassroomsTabFeedback",
  },
  { id: "tai-lieu", icon: FileText, label: "m02ClassroomsTabMaterials" },
  {
    id: "yeu-cau",
    icon: MessageSquareText,
    label: "m03StudentClassTabRequests",
  },
] as const;

/**
 * Tab lớp học của học viên. Tab (`?tab=`) đọc từ URL phía client: đổi tab tức
 * thì, không gọi lại máy chủ (nội dung từng tab tự tải và cache dữ liệu).
 */
export function StudentClassTabs({
  classId,
  membershipId,
  active: membershipActive,
}: {
  classId: string;
  membershipId: string;
  /** Membership đang học: mới hiện lối tắt báo vắng/gửi yêu cầu. */
  active: boolean;
}) {
  const t = useTranslations();
  const tabs = TABS.map((item) => ({ ...item, label: t(item.label) }));
  const raw = useSearchParams().get("tab") ?? undefined;
  // ADR 0013: link cũ `?tab=nhat-ky` mở tab Nhận xét.
  const active = pickTab(tabs, raw === "nhat-ky" ? "nhan-xet" : raw);
  const props = { classId, membershipId };
  return (
    <>
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m03StudentClassTitle")}
        variant="pills"
        shallow
      />
      {active === "tong-quan" && (
        <StudentClassOverview
          membershipId={membershipId}
          active={membershipActive}
        />
      )}
      {active === "lich-hoc" && <MemberScheduleSection {...props} />}
      {active === "chuyen-can" && <MemberAttendanceSection {...props} />}
      {active === "bao-vang" && <MemberAbsencesSection {...props} />}
      {active === "yeu-cau" && <MemberRequestsSection {...props} />}
      {active === "nhan-xet" && (
        <StudentFeedbackTab membershipId={membershipId} />
      )}
      {active === "tai-lieu" && (
        <StudentDocumentsTab membershipId={membershipId} />
      )}
    </>
  );
}
