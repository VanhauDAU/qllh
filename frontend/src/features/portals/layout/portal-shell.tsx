"use client";

import { Suspense } from "react";
import { NavigationTracker } from "../shared/back-navigation";

import {
  AnnouncementBanner,
  type PortalAnnouncement,
} from "./announcement-banner";
import { useTranslations } from "next-intl";
import type { Theme } from "@qllh/domain";
import { Separator } from "@qllh/ui/components/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@qllh/ui/components/sidebar";
import { TooltipProvider } from "@qllh/ui/components/tooltip";
import { cn } from "@qllh/ui/lib/utils";
import { portalPaths, type PortalKey } from "../paths";
import { HeaderClock } from "./header-clock";
import { LocaleSwitcher } from "./locale-switcher";
import { NotificationBell } from "./notification-bell";
import { PageTitle } from "./page-title";
import { PortalShellContext } from "./shell-context";
import { PortalSidebar } from "./portal-sidebar";
import { PortalTabBar } from "./portal-tab-bar";
import { RealtimeProvider } from "@/features/realtime";
import { SoundMenu } from "@/features/sound/sound-settings";
import { ThemeSwitcher } from "./theme-switcher";
import { UserMenu, type PortalUser } from "./user-menu";

/** Độ rộng nội dung theo cổng: cả ba cổng dùng chung một bề rộng cho đồng bộ. */
const contentWidth: Record<PortalKey, string> = {
  admin: "max-w-[1440px]",
  teacher: "max-w-[1440px]",
  student: "max-w-[1440px]",
};

export function PortalShell({
  portal,
  user,
  timezone,
  workspaceName,
  initialTheme,
  defaultSidebarOpen,
  announcements = [],
  children,
}: {
  portal: PortalKey;
  user: PortalUser;
  timezone: string;
  workspaceName?: string | null;
  initialTheme: Theme;
  defaultSidebarOpen: boolean;
  announcements?: PortalAnnouncement[];
  children: React.ReactNode;
}) {
  const t = useTranslations();

  const shell = (
    <PortalShellContext value={true}>
      <TooltipProvider delay={300}>
        <SidebarProvider
          data-portal-shell={portal}
          defaultOpen={defaultSidebarOpen}
          style={{ "--sidebar-width": "17rem" } as React.CSSProperties}
        >
          <a className="skip-link" href="#portal-content">
            {t("shellSkipToContent")}
          </a>
          <PortalSidebar
            portal={portal}
            user={user}
            workspaceName={workspaceName}
          />
          <SidebarInset className="min-w-0 bg-transparent">
            <header
              data-portal-header
              className="sticky top-0 z-20 px-2 pt-2 md:pl-0"
            >
              <div className="flex h-14 items-center gap-2 rounded-xl border bg-card/90 px-2 shadow-xs backdrop-blur md:px-3">
                <SidebarTrigger label={t("shellToggleSidebar")} />
                <Separator orientation="vertical" className="my-4 mr-1" />
                <PageTitle portal={portal} />
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <HeaderClock timezone={timezone} className="hidden xl:flex" />
                  {/* Thông báo M02 (Q07): giáo viên và học viên; Admin không có. */}
                  {portal === "admin" ? null : <NotificationBell />}
                  <LocaleSwitcher />
                  <ThemeSwitcher initialTheme={initialTheme} />
                  <SoundMenu
                    notifications={portal !== "admin"}
                    settingsHref={`${portalPaths[portal]}/account?tab=sound`}
                  />
                  {/* Máy tính: tài khoản nằm ở thẻ cuối sidebar; điện thoại mới cần nút này. */}
                  <Separator
                    orientation="vertical"
                    className="mx-1 my-4 hidden sm:block md:hidden"
                  />
                  <div className="md:hidden">
                    <UserMenu portal={portal} user={user} />
                  </div>
                </div>
              </div>
            </header>
            <div
              id="portal-content"
              tabIndex={-1}
              className={cn(
                "mx-auto w-full flex-1 px-4 pt-6 pb-12 outline-none md:pr-6 md:pl-4",
                contentWidth[portal],
                portal !== "admin" && "pb-28 md:pb-12",
              )}
            >
              <Suspense fallback={null}>
                <NavigationTracker />
              </Suspense>
              <AnnouncementBanner announcements={announcements} />
              {children}
            </div>
          </SidebarInset>
          {portal === "admin" ? null : <PortalTabBar portal={portal} />}
        </SidebarProvider>
      </TooltipProvider>
    </PortalShellContext>
  );
  // Realtime (ADR 0012): chỉ giáo viên/học viên có thông báo; Admin không có chuông.
  return portal === "admin" ? (
    shell
  ) : (
    <RealtimeProvider>{shell}</RealtimeProvider>
  );
}
