import {
  CalendarOff,
  CircleUserRound,
  Building2,
  GraduationCap,
  HardDrive,
  HeartPulse,
  IdCard,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  ScrollText,
  SlidersHorizontal,
  UserRoundPlus,
  Wrench,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/** Theo ADMIN-032; chia nhóm Người dùng / Vận hành / Hệ thống để menu 13 mục dễ quét. */
export const adminNavigation: PortalNavigation = {
  sections: [
    {
      id: "home",
      items: [{ label: "navOverview", icon: LayoutDashboard, href: "/admin" }],
    },
    {
      id: "users",
      label: "navGroupUsers",
      items: [
        { label: "navTeachers", icon: GraduationCap, href: "/admin/teachers" },
        {
          label: "navInvitations",
          icon: UserRoundPlus,
          href: "/admin/referrals",
        },
        { label: "navAccounts", icon: IdCard, href: "/admin/accounts" },
        { label: "navWorkspaces", icon: Building2, href: "/admin/workspaces" },
      ],
    },
    {
      id: "operations",
      label: "navOperations",
      items: [
        { label: "navStorage", icon: HardDrive, href: "/admin/storage" },
        { label: "navEmail", icon: Mail, href: "/admin/email" },
        {
          label: "navSupportRequests",
          icon: LifeBuoy,
          href: "/admin/support",
        },
        { label: "navAudit", icon: ScrollText, href: "/admin/audit" },
      ],
    },
    {
      id: "system",
      label: "navSystem",
      items: [
        {
          label: "navSettings",
          icon: SlidersHorizontal,
          href: "/admin/settings",
        },
        { label: "navHolidays", icon: CalendarOff, href: "/admin/holidays" },
        { label: "navMaintenance", icon: Wrench, href: "/admin/maintenance" },
        { label: "navHealth", icon: HeartPulse, href: "/admin/health" },
      ],
    },
  ],
  footer: [],
  account: [
    {
      label: "navMyProfile",
      icon: CircleUserRound,
      href: "/admin/account",
    },
  ],
};
