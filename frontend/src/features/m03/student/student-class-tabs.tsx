"use client";

import { useSearchParams } from "next/navigation";
import { useReplaceLegacyTab } from "@/features/portals/shared/query-link";
import { useTranslations } from "next-intl";
import {
  CalendarDays,
  ClipboardCheck,
  LayoutDashboard,
  MessageSquareText,
  MessageSquareHeart,
  NotebookPen,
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
import { StudentProgramTab } from "@/features/m04/program/student-program-tab";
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
  // ADR 0013 (Q09): tab Tài liệu gộp vào Chương trình; `?tab=tai-lieu` cũ chuyển sang đây.
  { id: "chuong-trinh", icon: NotebookPen, label: "m02ClassroomsTabProgram" },
  {
    id: "yeu-cau",
    icon: MessageSquareText,
    label: "m03StudentClassTabRequests",
  },
] as const;

/** Tab cũ còn trong link/thông báo đã gửi → tab mới (ADR 0013). */
const LEGACY_TABS: Record<string, string> = {
  "nhat-ky": "nhan-xet",
  "tai-lieu": "chuong-trinh",
};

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
  // ADR 0013: link cũ `?tab=nhat-ky` mở tab Nhận xét, `?tab=tai-lieu` mở Chương trình.
  const active = pickTab(tabs, (raw && LEGACY_TABS[raw]) || raw);
  useReplaceLegacyTab(LEGACY_TABS);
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
      {active === "chuong-trinh" && (
        <StudentProgramTab membershipId={membershipId} />
      )}
    </>
  );
}
