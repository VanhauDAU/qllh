import type { FeePolicy, FeeUnit } from "@qllh/domain/client";
import {
  BookOpenCheck,
  CalendarClock,
  ClipboardCheck,
  LayoutDashboard,
  MessageSquareHeart,
  NotebookPen,
  Settings2,
  TrendingUp,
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
  /** Nguồn link: tạo bằng Google Meet hay nhập tay (ADR 0008). */
  meetingProvider?: "MANUAL" | "GOOGLE_MEET";
  meetOwnerEmail?: string | null;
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
  /** ID membership trong lớp. */
  id: string;
  /** ID hồ sơ học viên của workspace (trang `/giaovien/hoc-vien/[id]`). */
  studentId: string;
  userId: string | null;
  code: string;
  name: string;
  email: string;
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
  // M04: nội dung tab do ClassFeedbackTab/ClassProgramTab (features/m04) đảm nhận.
  // ADR 0013: Nhận xét thay Nhật ký; `?tab=nhat-ky` cũ chuyển sang `nhan-xet`.
  {
    id: "nhan-xet",
    icon: MessageSquareHeart,
    label: "m02ClassroomsTabFeedback",
  },
  // ADR 0013 (Q09): Chương trình (giáo án + tài liệu) thay tab Tài liệu.
  {
    id: "chuong-trinh",
    icon: NotebookPen,
    label: "m02ClassroomsTabProgram",
  },
  {
    id: "bai-tap",
    icon: BookOpenCheck,
    label: "m02ClassroomsTabAssignments",
    coming: "m02ClassroomsComingAssignments",
  },
  {
    id: "tien-do",
    icon: TrendingUp,
    label: "m02ClassroomsTabProgress",
    coming: "m02ClassroomsComingProgress",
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

/** Tab cũ còn trong link/thông báo đã gửi → tab mới (ADR 0013). */
export const LEGACY_CLASS_TABS: Record<string, ClassTabId> = {
  "nhat-ky": "nhan-xet",
  "tai-lieu": "chuong-trinh",
  "bang-diem": "tien-do",
};

export type SettingsSectionId =
  "thong-tin" | "lich-hoc" | "hoc-phi" | "anh-lop" | "tuyen-sinh" | "ghi-chu";

/** Link tới tab (và mục trong tab Cài đặt) qua query, giữ được khi tải lại/chia sẻ. */
export function tabHref(tab: ClassTabId, section?: SettingsSectionId) {
  if (tab === "tong-quan") return "?";
  return `?tab=${tab}${section ? `&muc=${section}` : ""}`;
}
