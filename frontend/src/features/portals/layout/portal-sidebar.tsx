"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/brand-logo";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
} from "@qllh/ui/components/sidebar";
import { portalPaths, toPortalPath, type PortalKey } from "../paths";
import { portalNavigation } from "../navigation";
import { NavLinkItem, PortalNav } from "./portal-nav";
import { portalLongLabel } from "./portal-labels";
import { SidebarUserCard, type PortalUser } from "./user-menu";

export function PortalSidebar({
  portal,
  user,
  workspaceName,
}: {
  portal: PortalKey;
  user: PortalUser;
  workspaceName?: string | null;
}) {
  const t = useTranslations();
  const pathname = toPortalPath(portal, usePathname());
  const navigation = portalNavigation[portal];
  const subtitle = workspaceName || t(portalLongLabel[portal]);

  return (
    <Sidebar
      variant="floating"
      collapsible="icon"
      mobileTitle={t("shellNavigation")}
    >
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              tooltip={t("brand")}
              render={
                <Link href={portalPaths[portal]} aria-label={t("brand")} />
              }
            >
              <BrandLogo
                compact
                className="hidden size-8 shrink-0 object-contain group-data-[collapsible=icon]:block"
              />
              <span className="flex min-w-0 flex-1 items-center gap-2 group-data-[collapsible=icon]:hidden">
                <BrandLogo className="block h-10 w-28 shrink-0" />
                <span className="truncate text-xs text-muted-foreground">
                  {subtitle}
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent className="gap-0">
        <nav aria-label={t("shellNavigation")}>
          <PortalNav navigation={navigation} pathname={pathname} />
        </nav>
      </SidebarContent>
      <SidebarSeparator />
      <SidebarFooter className="gap-1">
        {navigation.footer.length ? (
          <>
            <SidebarMenu className="gap-0.5">
              {navigation.footer.map((item) => (
                <NavLinkItem key={item.label} item={item} pathname={pathname} />
              ))}
            </SidebarMenu>
            <div aria-hidden className="mx-1 my-1 h-px bg-sidebar-border" />
          </>
        ) : null}
        <SidebarUserCard portal={portal} user={user} />
      </SidebarFooter>
      <SidebarRail
        aria-label={t("shellToggleSidebar")}
        title={t("shellToggleSidebar")}
      />
    </Sidebar>
  );
}
