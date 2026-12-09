"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Sprout } from "lucide-react";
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
import { portalPaths, type PortalKey } from "../paths";
import { portalNavigation } from "../navigation";
import { NavLinkItem, PortalNav } from "./portal-nav";
import { portalLongLabel } from "./portal-labels";

export function PortalSidebar({
  portal,
  workspaceName,
}: {
  portal: PortalKey;
  workspaceName?: string | null;
}) {
  const t = useTranslations();
  const pathname = usePathname();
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
              render={<Link href={portalPaths[portal]} />}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                <Sprout />
              </span>
              <span className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate font-semibold">{t("brand")}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {subtitle}
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <nav aria-label={t("shellNavigation")}>
          <PortalNav navigation={navigation} />
        </nav>
      </SidebarContent>
      <SidebarSeparator />
      <SidebarFooter>
        <SidebarMenu className="gap-0.5">
          {navigation.secondary.map((item) => (
            <NavLinkItem key={item.label} item={item} pathname={pathname} />
          ))}
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail
        aria-label={t("shellToggleSidebar")}
        title={t("shellToggleSidebar")}
      />
    </Sidebar>
  );
}
