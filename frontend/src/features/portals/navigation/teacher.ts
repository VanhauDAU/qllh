import {
  Award,
  BookOpen,
  CalendarDays,
  CircleUserRound,
  ClipboardCheck,
  FilePen,
  FolderOpen,
  HandCoins,
  LayoutDashboard,
  LibraryBig,
  LifeBuoy,
  MessageSquareHeart,
  School,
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
 * Menu gọn: hai trang dùng hằng ngày luôn hiện, phần còn lại chia ba nhóm theo
 * công việc và mỗi lúc chỉ một nhóm mở. Học phí chưa có trang nên đang ẩn, vì
 * vậy Tuyển sinh hiện thẳng; thêm `href` cho Học phí thì nhóm tự xuất hiện.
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
      id: "classes",
      label: "navSectionClasses",
      icon: School,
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
          label: "navLessonFeedback",
          icon: MessageSquareHeart,
          href: "/giaovien/nhan-xet",
        },
      ],
    },
    {
      id: "materials",
      label: "navSectionMaterials",
      icon: LibraryBig,
      items: [
        { label: "navCourses", icon: BookOpen, href: "/giaovien/khoa-hoc" },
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
    {
      id: "admissions",
      label: "navSectionAdmissions",
      icon: HandCoins,
      items: [
        {
          label: "navAdmissions",
          icon: UserRoundPlus,
          href: "/giaovien/tuyen-sinh",
        },
        { label: "navTuition", icon: Wallet },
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
