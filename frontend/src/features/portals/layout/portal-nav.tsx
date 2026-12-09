"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@qllh/ui/components/collapsible";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@qllh/ui/components/sidebar";
import { cn } from "@qllh/ui/lib/utils";
import {
  findActiveTrail,
  groupHasActive,
  isActiveHref,
  type NavGroup,
  type NavLink,
  type PortalNavigation,
} from "../navigation";

/**
 * Menu chính kiểu accordion: chỉ một nhóm mở tại một thời điểm, nhóm chứa
 * trang hiện tại tự mở khi đổi trang. Khi sidebar thu về dạng icon, nhóm
 * hiển thị thành menu bay ra khi rê chuột.
 */
export function PortalNav({ navigation }: { navigation: PortalNavigation }) {
  const pathname = usePathname();
  const { state, isMobile } = useSidebar();
  const activeGroupId = findActiveTrail(navigation, pathname).group?.id ?? null;
  const [accordion, setAccordion] = useState({
    pathname,
    openId: activeGroupId,
  });
  // Đổi trang thì mở nhóm của trang mới (cập nhật state trong render, không dùng effect).
  if (accordion.pathname !== pathname) {
    setAccordion({ pathname, openId: activeGroupId ?? accordion.openId });
  }
  const iconOnly = state === "collapsed" && !isMobile;

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {navigation.main.map((entry) => {
            if (entry.type === "link")
              return (
                <NavLinkItem
                  key={entry.label}
                  item={entry}
                  pathname={pathname}
                />
              );
            if (iconOnly)
              return (
                <NavGroupFlyout
                  key={entry.id}
                  group={entry}
                  pathname={pathname}
                />
              );
            return (
              <NavGroupCollapsible
                key={entry.id}
                group={entry}
                pathname={pathname}
                open={accordion.openId === entry.id}
                onOpenChange={(open) =>
                  setAccordion({ pathname, openId: open ? entry.id : null })
                }
              />
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

/** Mục phẳng; dùng cho cả menu chính và menu cá nhân ở chân sidebar. */
export function NavLinkItem({
  item,
  pathname,
}: {
  item: NavLink;
  pathname: string;
}) {
  const t = useTranslations();
  const { isMobile, setOpenMobile } = useSidebar();
  const Icon = item.icon;
  const label = t(item.label);

  if (!item.href)
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          aria-disabled
          tooltip={`${label} · ${t("shellPlanned")}`}
          className="cursor-default text-sidebar-foreground/60 hover:bg-transparent hover:text-sidebar-foreground/60 aria-disabled:pointer-events-auto aria-disabled:opacity-100"
        >
          <Icon />
          <span className="flex-1 truncate">{label}</span>
          <PlannedBadge />
        </SidebarMenuButton>
      </SidebarMenuItem>
    );

  const active = isActiveHref(pathname, item.href);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        render={
          <Link
            href={item.href}
            aria-current={active ? "page" : undefined}
            onClick={() => isMobile && setOpenMobile(false)}
          />
        }
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function NavGroupCollapsible({
  group,
  pathname,
  open,
  onOpenChange,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const { isMobile, setOpenMobile } = useSidebar();
  const Icon = group.icon;
  const hasActive = groupHasActive(group, pathname);

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      render={<SidebarMenuItem />}
    >
      <CollapsibleTrigger
        render={
          <SidebarMenuButton
            className={cn(
              hasActive && "font-medium text-sidebar-accent-foreground",
            )}
          />
        }
      >
        <Icon />
        <span className="flex-1 truncate">{t(group.label)}</span>
        <ChevronRight className="text-sidebar-foreground/50 transition-transform duration-200 group-data-panel-open/menu-button:rotate-90 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <SidebarMenuSub className="mt-0.5 mb-1 gap-0.5">
          {group.items.map((item) => {
            const label = t(item.label);
            const ItemIcon = item.icon;
            if (!item.href)
              return (
                <SidebarMenuSubItem key={item.label}>
                  <SidebarMenuSubButton
                    aria-disabled
                    render={<div />}
                    className="cursor-default text-sidebar-foreground/60 hover:bg-transparent hover:text-sidebar-foreground/60 aria-disabled:pointer-events-auto aria-disabled:opacity-100 [&>svg]:text-sidebar-foreground/40"
                  >
                    <ItemIcon />
                    <span className="flex-1 truncate">{label}</span>
                    <PlannedBadge />
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            const active = isActiveHref(pathname, item.href);
            return (
              <SidebarMenuSubItem key={item.label}>
                <SidebarMenuSubButton
                  isActive={active}
                  className="[&>svg]:text-sidebar-foreground/50 data-active:font-medium data-active:[&>svg]:text-sidebar-accent-foreground"
                  render={
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      onClick={() => isMobile && setOpenMobile(false)}
                    />
                  }
                >
                  <ItemIcon />
                  <span>{label}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

function NavGroupFlyout({
  group,
  pathname,
}: {
  group: NavGroup;
  pathname: string;
}) {
  const t = useTranslations();
  const Icon = group.icon;
  const label = t(group.label);

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger
          openOnHover
          delay={60}
          closeDelay={150}
          aria-label={label}
          render={
            <SidebarMenuButton isActive={groupHasActive(group, pathname)} />
          }
        >
          <Icon />
          <span>{label}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          align="start"
          sideOffset={12}
          className="w-60"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {group.items.map((item) => {
              const ItemIcon = item.icon;
              const itemLabel = t(item.label);
              if (!item.href)
                return (
                  <DropdownMenuItem key={item.label} disabled>
                    <ItemIcon />
                    <span className="flex-1 truncate">{itemLabel}</span>
                    <PlannedBadge />
                  </DropdownMenuItem>
                );
              const active = isActiveHref(pathname, item.href);
              return (
                <DropdownMenuItem
                  key={item.label}
                  className={cn(
                    active && "bg-accent font-medium text-accent-foreground",
                  )}
                  render={
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                    />
                  }
                >
                  <ItemIcon />
                  {itemLabel}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function PlannedBadge() {
  const t = useTranslations();
  return (
    <span className="shrink-0 rounded-full bg-muted px-1.5 py-px text-[10px] leading-4 font-medium text-muted-foreground">
      {t("shellPlanned")}
    </span>
  );
}
