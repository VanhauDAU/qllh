import {
  Award,
  BookOpen,
  CalendarDays,
  CircleUserRound,
  FilePen,
  FileText,
  FolderOpen,
  LayoutDashboard,
  LifeBuoy,
  MailOpen,
  MessageSquareHeart,
  School,
  Wallet,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/** Học viên ưu tiên mobile (LOCALE-014): menu ngắn, chỉ một nhóm "Học tập". */
export const studentNavigation: PortalNavigation = {
  main: [
    {
      type: "link",
      label: "navOverview",
      icon: LayoutDashboard,
      href: "/hocvien",
      mobile: true,
    },
    { type: "link", label: "navStudySchedule", icon: CalendarDays },
    {
      type: "link",
      label: "navMyClasses",
      icon: School,
      href: "/hocvien/lop-hoc",
      mobile: true,
    },
    {
      type: "link",
      label: "m02AdmissionsNavInvitations",
      icon: MailOpen,
      href: "/hocvien/loi-moi",
    },
    {
      type: "link",
      label: "m02AdmissionsNavApplications",
      icon: FileText,
      href: "/hocvien/don-dang-ky",
    },
    {
      type: "group",
      id: "study",
      label: "navStudy",
      icon: BookOpen,
      items: [
        { type: "link", label: "navMaterials", icon: FolderOpen },
        { type: "link", label: "navAssignments", icon: FilePen },
        { type: "link", label: "navResults", icon: Award },
        { type: "link", label: "navFeedback", icon: MessageSquareHeart },
      ],
    },
    { type: "link", label: "navTuition", icon: Wallet },
  ],
  secondary: [
    {
      type: "link",
      label: "navSupport",
      icon: LifeBuoy,
      href: "/hocvien/support",
      mobile: true,
    },
    {
      type: "link",
      label: "navAccount",
      icon: CircleUserRound,
      href: "/hocvien/account",
      mobile: true,
    },
  ],
};
