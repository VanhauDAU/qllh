import {
  Activity,
  Building2,
  CalendarOff,
  CircleUserRound,
  GraduationCap,
  HardDrive,
  HeartPulse,
  IdCard,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  ScrollText,
  Settings2,
  SlidersHorizontal,
  UserRoundPlus,
  UsersRound,
  Wrench,
} from "lucide-react";
import type { PortalNavigation } from "./types";

/** Theo ADMIN-032; nhóm lại để menu 13 mục không bị dài. */
export const adminNavigation: PortalNavigation = {
  main: [
    {
      type: "link",
      label: "navOverview",
      icon: LayoutDashboard,
      href: "/admin",
    },
    {
      type: "group",
      id: "users",
      label: "navGroupUsers",
      icon: UsersRound,
      items: [
        {
          type: "link",
          label: "navTeachers",
          icon: GraduationCap,
          href: "/admin/teachers",
        },
        {
          type: "link",
          label: "navInvitations",
          icon: UserRoundPlus,
          href: "/admin/referrals",
        },
        {
          type: "link",
          label: "navAccounts",
          icon: IdCard,
          href: "/admin/accounts",
        },
      ],
    },
    {
      type: "link",
      label: "navWorkspaces",
      icon: Building2,
      href: "/admin/workspaces",
    },
    {
      type: "group",
      id: "operations",
      label: "navOperations",
      icon: Activity,
      items: [
        {
          type: "link",
          label: "navStorage",
          icon: HardDrive,
          href: "/admin/storage",
        },
        { type: "link", label: "navEmail", icon: Mail, href: "/admin/email" },
        {
          type: "link",
          label: "navSupportRequests",
          icon: LifeBuoy,
          href: "/admin/support",
        },
        {
          type: "link",
          label: "navAudit",
          icon: ScrollText,
          href: "/admin/audit",
        },
      ],
    },
    {
      type: "group",
      id: "system",
      label: "navSystem",
      icon: Settings2,
      items: [
        {
          type: "link",
          label: "navSettings",
          icon: SlidersHorizontal,
          href: "/admin/settings",
        },
        {
          type: "link",
          label: "navHolidays",
          icon: CalendarOff,
          href: "/admin/holidays",
        },
        {
          type: "link",
          label: "navMaintenance",
          icon: Wrench,
          href: "/admin/maintenance",
        },
        {
          type: "link",
          label: "navHealth",
          icon: HeartPulse,
          href: "/admin/health",
        },
      ],
    },
  ],
  secondary: [
    {
      type: "link",
      label: "navMyProfile",
      icon: CircleUserRound,
      href: "/admin/account",
    },
  ],
};
