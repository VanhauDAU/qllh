"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BookOpenText,
  ChartNoAxesCombined,
  CircleHelp,
  ClipboardList,
  HardDrive,
  HeartPulse,
  LayoutDashboard,
  Mail,
  Menu,
  Settings2,
  ShieldCheck,
  UserCircle2,
  UserRoundPlus,
  UsersRound,
  Wrench,
  X,
} from "lucide-react";
import type { Theme } from "@qllh/domain";
import { Brand } from "@/components/brand";
import { Preferences } from "@/components/preferences";
import { SignOutButton } from "./sign-out-button";

const icons = {
  dashboard: LayoutDashboard,
  teachers: UsersRound,
  invitations: UserRoundPlus,
  accounts: UserCircle2,
  workspace: BookOpenText,
  storage: HardDrive,
  email: Mail,
  support: CircleHelp,
  audit: ClipboardList,
  settings: Settings2,
  maintenance: Wrench,
  health: HeartPulse,
  profile: ShieldCheck,
} as const;
export type PortalNavItem = {
  href: string;
  label: string;
  icon: keyof typeof icons;
};
export type PortalNavGroup = { title: string; items: PortalNavItem[] };

export function PortalShell({
  portal,
  title,
  brandLabel,
  groups,
  initialTheme,
  logoutLabel,
  menuLabel,
  children,
}: {
  portal: "admin" | "teacher" | "student";
  title: string;
  brandLabel: string;
  groups: PortalNavGroup[];
  initialTheme: Theme;
  logoutLabel: string;
  menuLabel: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const home = { admin: "/admin", teacher: "/giaovien", student: "/hocvien" }[
    portal
  ];
  const activeItem = groups
    .flatMap((group) => group.items)
    .find((item) => item.href === pathname);
  return (
    <div className={`portal-layout portal-layout-${portal}`}>
      <a className="skip-link" href="#portal-content">
        {title}
      </a>
      <header className="portal-header">
        <div className="portal-header-start">
          <button
            type="button"
            className="portal-menu-button"
            aria-label={menuLabel}
            aria-expanded={open || !collapsed}
            aria-controls="portal-navigation"
            onClick={() => {
              if (window.matchMedia("(max-width: 800px)").matches)
                setOpen((value) => !value);
              else setCollapsed((value) => !value);
            }}
          >
            {open ? (
              <X size={20} aria-hidden />
            ) : (
              <Menu size={20} aria-hidden />
            )}
          </button>
          <Brand label={brandLabel} href={home} />
          <span className="portal-header-divider" aria-hidden />
          <span className="portal-header-location">
            {title}
            <span aria-hidden> / </span>
            <strong>{activeItem?.label ?? title}</strong>
          </span>
        </div>
        <div className="portal-header-actions">
          <Preferences initialTheme={initialTheme} />
          <SignOutButton label={logoutLabel} returnTo={home} />
        </div>
      </header>
      <div
        className={`portal-body ${collapsed && portal !== "student" ? "portal-body-collapsed" : ""}`}
      >
        <nav
          id="portal-navigation"
          className={`portal-nav ${open ? "portal-nav-open" : ""}`}
          aria-label={title}
        >
          <div className="portal-sidebar-intro">
            <ChartNoAxesCombined size={19} aria-hidden />
            <span>{title}</span>
          </div>
          {groups.map((group) => (
            <div className="portal-nav-group" key={group.title}>
              <p className="portal-nav-group-title">{group.title}</p>
              {group.items.map((item) => {
                const active = pathname === item.href;
                const Icon = icons[item.icon];
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`portal-nav-link ${active ? "portal-nav-link-active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? item.label : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <Icon size={18} strokeWidth={1.8} aria-hidden />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
          <div className="portal-mobile-logout">
            <SignOutButton label={logoutLabel} returnTo={home} />
          </div>
        </nav>
        {open ? (
          <button
            type="button"
            className="portal-nav-backdrop"
            aria-label={menuLabel}
            onClick={() => setOpen(false)}
          />
        ) : null}
        <main id="portal-content" className="portal-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  );
}
