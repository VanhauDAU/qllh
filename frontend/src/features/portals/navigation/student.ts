import {
  Award,
  CalendarDays,
  CircleUserRound,
  FilePen,
  FolderOpen,
  LayoutDashboard,
  LifeBuoy,
  MessageSquareHeart,
  School,
  Wallet,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/** Học viên ưu tiên mobile (LOCALE-014): menu ngắn, hai nhóm Học tập và Cá nhân. */
export const studentNavigation: PortalNavigation = {
  sections: [
    {
      id: "home",
      items: [
        {
          label: "navOverview",
          icon: LayoutDashboard,
          href: "/hocvien",
          mobile: true,
        },
        {
          label: "navStudySchedule",
          icon: CalendarDays,
          href: "/hocvien/lich-hoc",
          mobile: true,
        },
      ],
    },
    {
      id: "study",
      label: "navStudy",
      items: [
        {
          label: "navMyClasses",
          icon: School,
          href: "/hocvien/lop-hoc",
          mobile: true,
        },
        {
          label: "navMaterials",
          icon: FolderOpen,
          href: "/hocvien/tai-lieu",
        },
        { label: "navAssignments", icon: FilePen, href: "/hocvien/bai-tap" },
        { label: "navResults", icon: Award, href: "/hocvien/ket-qua" },
      ],
    },
    {
      id: "personal",
      label: "navGroupPersonal",
      items: [
        { label: "navTuition", icon: Wallet },
        { label: "navFeedback", icon: MessageSquareHeart },
      ],
    },
  ],
  footer: [
    {
      label: "navSupport",
      icon: LifeBuoy,
      href: "/hocvien/support",
      mobile: true,
    },
  ],
  account: [
    {
      label: "navAccount",
      icon: CircleUserRound,
      href: "/hocvien/account",
      mobile: true,
    },
  ],
};
