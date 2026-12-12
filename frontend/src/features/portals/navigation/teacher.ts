import {
  Award,
  BookOpen,
  CalendarDays,
  CircleUserRound,
  ClipboardCheck,
  FilePen,
  FolderOpen,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareHeart,
  Settings,
  UserRoundPlus,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/** Đường dẫn trang Cài đặt trung tâm của giáo viên. */
export const TEACHER_SETTINGS_PATH = "/giaovien/cai-dat";

/**
 * Menu chính chỉ còn việc hằng ngày, chia theo nhóm: Vận hành (lớp, học viên,
 * điểm danh, tuyển sinh, học phí) và Giảng dạy (khóa học, nhật ký, học liệu).
 * Thiết lập ít dùng (workspace, trang công khai, giới thiệu giáo viên) gom về
 * Cài đặt trung tâm ở chân sidebar.
 */
export const teacherNavigation: PortalNavigation = {
  sections: [
    {
      id: "home",
      items: [
        {
          label: "navOverview",
          icon: LayoutDashboard,
          href: "/giaovien",
          mobile: true,
        },
        {
          label: "navSchedule",
          icon: CalendarDays,
          href: "/giaovien/lich-day",
          mobile: true,
        },
      ],
    },
    {
      id: "operations",
      label: "navSectionOperations",
      items: [
        {
          label: "navClasses",
          icon: Users,
          href: "/giaovien/lop-hoc",
          mobile: true,
        },
        {
          label: "navStudents",
          icon: UsersRound,
          href: "/giaovien/hoc-vien",
          mobile: true,
        },
        {
          label: "navAttendance",
          icon: ClipboardCheck,
          href: "/giaovien/diem-danh",
        },
        {
          label: "navAdmissions",
          icon: UserRoundPlus,
          href: "/giaovien/tuyen-sinh",
        },
        { label: "navTuition", icon: Wallet },
      ],
    },
    {
      id: "teaching",
      label: "navSectionTeaching",
      items: [
        { label: "navCourses", icon: BookOpen, href: "/giaovien/khoa-hoc" },
        {
          label: "navLessonFeedback",
          icon: MessageSquareHeart,
          href: "/giaovien/nhan-xet",
        },
        {
          label: "navDocuments",
          icon: FolderOpen,
          href: "/giaovien/tai-lieu",
        },
        {
          label: "navAssignments",
          icon: FilePen,
          href: "/giaovien/bai-tap",
        },
        { label: "navGrading", icon: Award, href: "/giaovien/cham-bai" },
      ],
    },
  ],
  footer: [
    { label: "navSupport", icon: LifeBuoy, href: "/giaovien/support" },
    {
      label: "navCenterSettings",
      icon: Settings,
      href: TEACHER_SETTINGS_PATH,
      subpages: [
        { href: "/giaovien/workspace", label: "navWorkspace" },
        { href: "/giaovien/public-profile", label: "navPublicProfile" },
        { href: "/giaovien/referrals", label: "navReferTeacher" },
      ],
    },
  ],
  account: [
    {
      label: "navAccount",
      icon: CircleUserRound,
      href: "/giaovien/account",
    },
  ],
};
