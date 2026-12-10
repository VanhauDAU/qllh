import type { FeePolicy, FeeUnit } from "@qllh/domain/client";
import {
  BookOpenCheck,
  CalendarClock,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  NotebookPen,
  Settings2,
  Trophy,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";

export type ClassDetail = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
  version: number;
  capacity: number;
  mode: "ONLINE" | "IN_PERSON";
  location: string | null;
  meetingUrl: string | null;
  expectedStart: string | null;
  expectedEnd: string | null;
  baseFee: string;
  feeUnit: FeeUnit;
  feePolicy: FeePolicy;
  timezone: string;
  plannedWeekdays?: number[];
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
  plannedDayTimes?: Record<string, string> | null;
  plannedSessions?: number | null;
  admissionStatus?: "NOT_OPEN" | "OPEN" | "CLOSED";
  course: { id: string; code: string; name: string };
  imageAssetId: string | null;
  note: { body: string; version: number } | null;
};

export type ClassStats = {
  capacity: number;
  occupied: number;
  available: number;
  pendingApplications: number;
  liveHolds: number;
  waiting: number;
  members: number;
};

export type ClassStudent = {
  id: string;
  code: string;
  name: string;
  status: string;
  joinedAt: string;
};

export type LifecycleAction =
  "activate" | "complete" | "reopen" | "archive" | "restore" | "delete";

/** Tab của trang chi tiết lớp (CLASS-033); `coming` = thuộc milestone sau. */
export const CLASS_TABS = [
  { id: "tong-quan", icon: LayoutDashboard, label: "m02ClassroomsTabOverview" },
  { id: "tuyen-sinh", icon: UserPlus, label: "m02ClassroomsTabAdmissions" },
  { id: "hoc-vien", icon: Users, label: "m02ClassroomsTabStudents" },
  { id: "lich-hoc", icon: CalendarClock, label: "m02ClassroomsTabSchedule" },
  {
    id: "diem-danh",
    icon: ClipboardCheck,
    label: "m02ClassroomsTabAttendance",
  },
  {
    id: "nhat-ky",
    icon: NotebookPen,
    label: "m02ClassroomsTabJournal",
    coming: "m02ClassroomsComingJournal",
  },
  {
    id: "tai-lieu",
    icon: FileText,
    label: "m02ClassroomsTabMaterials",
    coming: "m02ClassroomsComingMaterials",
  },
  {
    id: "bai-tap",
    icon: BookOpenCheck,
    label: "m02ClassroomsTabAssignments",
    coming: "m02ClassroomsComingAssignments",
  },
  {
    id: "bang-diem",
    icon: Trophy,
    label: "m02ClassroomsTabGrades",
    coming: "m02ClassroomsComingGrades",
  },
  {
    id: "hoc-phi",
    icon: Wallet,
    label: "m02ClassroomsTabTuition",
    coming: "m02ClassroomsComingTuition",
  },
  { id: "cai-dat", icon: Settings2, label: "m02ClassroomsTabSettings" },
] as const;

export type ClassTabId = (typeof CLASS_TABS)[number]["id"];

export type SettingsSectionId =
  "thong-tin" | "lich-hoc" | "hoc-phi" | "anh-lop" | "ghi-chu";

/** Link tới tab (và mục trong tab Cài đặt) qua query, giữ được khi tải lại/chia sẻ. */
export function tabHref(tab: ClassTabId, section?: SettingsSectionId) {
  if (tab === "tong-quan") return "?";
  return `?tab=${tab}${section ? `&muc=${section}` : ""}`;
}
