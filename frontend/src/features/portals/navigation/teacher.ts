import {
  Award,
  BookOpen,
  Building2,
  CalendarDays,
  CircleUserRound,
  ClipboardCheck,
  FilePen,
  FolderOpen,
  Globe,
  IdCard,
  LayoutDashboard,
  Library,
  LifeBuoy,
  MessageSquareHeart,
  NotebookPen,
  PanelsTopLeft,
  School,
  Settings2,
  UserRoundPlus,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/**
 * Lịch dạy, Học viên, Học phí dùng hằng ngày nên để phẳng; các nghiệp vụ
 * nhiều bước (đào tạo, tuyển sinh, học liệu, trang giới thiệu) mới nhóm lại.
 */
export const teacherNavigation: PortalNavigation = {
  main: [
    {
      type: "link",
      label: "navOverview",
      icon: LayoutDashboard,
      href: "/giaovien",
      mobile: true,
    },
    {
      type: "link",
      label: "navSchedule",
      icon: CalendarDays,
      href: "/giaovien/lich-day",
      mobile: true,
    },
    {
      type: "group",
      id: "training",
      label: "navTraining",
      icon: School,
      items: [
        {
          type: "link",
          label: "navCourses",
          icon: BookOpen,
          href: "/giaovien/khoa-hoc",
        },
        {
          type: "link",
          label: "navClasses",
          icon: Users,
          href: "/giaovien/lop-hoc",
          mobile: true,
        },
        {
          type: "link",
          label: "navAttendance",
          icon: ClipboardCheck,
          href: "/giaovien/diem-danh",
        },
        {
          type: "link",
          label: "navJournal",
          icon: NotebookPen,
          href: "/giaovien/nhat-ky",
        },
      ],
    },
    {
      type: "link",
      label: "navAdmissions",
      icon: UserRoundPlus,
      href: "/giaovien/tuyen-sinh",
    },
    {
      type: "link",
      label: "navStudents",
      icon: UsersRound,
      href: "/giaovien/hoc-vien",
      mobile: true,
    },
    {
      type: "group",
      id: "learning",
      label: "navLearning",
      icon: Library,
      items: [
        {
          type: "link",
          label: "navDocuments",
          icon: FolderOpen,
          href: "/giaovien/tai-lieu",
        },
        { type: "link", label: "navAssignments", icon: FilePen },
        { type: "link", label: "navGrading", icon: Award },
      ],
    },
    { type: "link", label: "navTuition", icon: Wallet },
    {
      type: "group",
      id: "site",
      label: "navSite",
      icon: Globe,
      items: [
        { type: "link", label: "navWebsite", icon: PanelsTopLeft },
        {
          type: "link",
          label: "navPublicProfile",
          icon: IdCard,
          href: "/giaovien/public-profile",
        },
        { type: "link", label: "navFeedback", icon: MessageSquareHeart },
      ],
    },
    {
      type: "group",
      id: "workspace",
      label: "navWorkspaces",
      icon: Building2,
      items: [
        {
          type: "link",
          label: "navWorkspace",
          icon: Settings2,
          href: "/giaovien/workspace",
        },
        {
          type: "link",
          label: "navReferTeacher",
          icon: UserRoundPlus,
          href: "/giaovien/referrals",
        },
      ],
    },
  ],
  secondary: [
    {
      type: "link",
      label: "navSupport",
      icon: LifeBuoy,
      href: "/giaovien/support",
    },
    {
      type: "link",
      label: "navAccount",
      icon: CircleUserRound,
      href: "/giaovien/account",
    },
  ],
};
