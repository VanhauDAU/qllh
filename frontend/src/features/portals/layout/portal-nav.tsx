"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";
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
  isActiveHref,
  isActiveLink,
  isCollapsibleSection,
  visibleItems,
  type NavLink,
  type NavSection,
  type PortalNavigation,
} from "../navigation";

/**
 * Menu chính. Cổng có nhóm thu/mở (giáo viên) dùng kiểu cha con; cổng khác chia
 * nhóm với mọi mục luôn hiện: chữ nhỏ phía trên, đường kẻ bên dưới, và khi
 * sidebar thu về dạng icon thì chỉ còn đường kẻ ngắn phân cách.
 */
export function PortalNav({ navigation }: { navigation: PortalNavigation }) {
  const pathname = usePathname();
  if (navigation.sections.some((section) => section.icon))
    return <AccordionNav sections={navigation.sections} pathname={pathname} />;
  return (
    <>
      {navigation.sections.map((section) => (
        <NavSectionBlock
          key={section.id}
          section={section}
          pathname={pathname}
        />
      ))}
    </>
  );
}

const hasActiveItem = (section: NavSection, pathname: string) =>
  section.items.some((item) => isActiveLink(pathname, item));

/** `page` khi ở đúng trang của mục, `true` khi ở trang con được gom vào mục. */
function ariaCurrent(pathname: string, item: NavLink) {
  if (isActiveHref(pathname, item.href)) return "page" as const;
  return isActiveLink(pathname, item) ? ("true" as const) : undefined;
}

/**
 * Menu cha con, mỗi lúc chỉ một nhóm mở. Sang trang thuộc nhóm khác thì nhóm đó
 * tự mở; sang trang không thuộc nhóm nào thì giữ nguyên để menu không nhảy.
 */
function AccordionNav({
  sections,
  pathname,
}: {
  sections: NavSection[];
  pathname: string;
}) {
  const { state, isMobile } = useSidebar();
  const activeId =
    sections.find(
      (section) =>
        isCollapsibleSection(section) && hasActiveItem(section, pathname),
    )?.id ?? null;
  const [accordion, setAccordion] = useState({ pathname, openId: activeId });
  // Cập nhật ngay trong render khi đổi trang, không cần effect.
  if (accordion.pathname !== pathname)
    setAccordion({ pathname, openId: activeId ?? accordion.openId });
  const iconOnly = state === "collapsed" && !isMobile;

  return (
    <SidebarGroup>
      <SidebarMenu className="gap-0.5">
        {sections.flatMap((section) => {
          if (!isCollapsibleSection(section))
            return visibleItems(section).map((item) => (
              <NavLinkItem key={item.label} item={item} pathname={pathname} />
            ));
          if (iconOnly)
            return (
              <NavSectionFlyout
                key={section.id}
                section={section}
                pathname={pathname}
              />
            );
          return (
            <NavSectionCollapsible
              key={section.id}
              section={section}
              pathname={pathname}
              open={accordion.openId === section.id}
              onOpenChange={(open) =>
                setAccordion({ pathname, openId: open ? section.id : null })
              }
            />
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function NavSectionCollapsible({
  section,
  pathname,
  open,
  onOpenChange,
}: {
  section: NavSection;
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations();
  const { isMobile, setOpenMobile } = useSidebar();
  const Icon = section.icon!;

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
              itemClass,
              // Nhóm chứa trang đang mở vẫn nhận ra được khi đã thu lại.
              hasActiveItem(section, pathname) &&
                "font-medium [&>svg:first-child]:text-primary",
            )}
          />
        }
      >
        <Icon />
        <span className="flex-1 truncate">{t(section.label!)}</span>
        <ChevronRight className="transition-transform duration-200 group-data-panel-open/menu-button:rotate-90 motion-reduce:transition-none" />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <SidebarMenuSub className="mr-0 ml-4.5 gap-0.5 pr-0 pl-2">
          {visibleItems(section).map((item) => {
            const ItemIcon = item.icon;
            return (
              <SidebarMenuSubItem key={item.label}>
                <SidebarMenuSubButton
                  isActive={isActiveLink(pathname, item)}
                  className={cn(
                    itemClass,
                    "focus-visible:ring-inset data-active:font-medium md:h-8",
                  )}
                  render={
                    <Link
                      href={item.href!}
                      aria-current={ariaCurrent(pathname, item)}
                      onClick={() => isMobile && setOpenMobile(false)}
                    />
                  }
                >
                  <ItemIcon />
                  <span>{t(item.label)}</span>
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            );
          })}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

/** Sidebar chỉ còn icon: nhóm mở thành menu bay ra bên phải khi rê chuột hoặc bấm. */
function NavSectionFlyout({
  section,
  pathname,
}: {
  section: NavSection;
  pathname: string;
}) {
  const t = useTranslations();
  const Icon = section.icon!;
  const label = t(section.label!);

  return (
    <SidebarMenuItem>
      <DropdownMenu>
        <DropdownMenuTrigger
          openOnHover
          delay={60}
          closeDelay={150}
          aria-label={label}
          render={
            <SidebarMenuButton
              isActive={hasActiveItem(section, pathname)}
              className={itemClass}
            />
          }
        >
          <Icon />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          align="start"
          sideOffset={12}
          className="w-56"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {visibleItems(section).map((item) => {
              const ItemIcon = item.icon;
              return (
                <DropdownMenuItem
                  key={item.label}
                  className={cn(
                    "h-8 gap-2.5 px-2",
                    isActiveLink(pathname, item) &&
                      "font-medium [&>svg]:text-primary",
                  )}
                  render={
                    <Link
                      href={item.href!}
                      aria-current={ariaCurrent(pathname, item)}
                    />
                  }
                >
                  <ItemIcon />
                  <span className="truncate">{t(item.label)}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

function NavSectionBlock({
  section,
  pathname,
}: {
  section: NavSection;
  pathname: string;
}) {
  const t = useTranslations();
  const labelId = useId();
  return (
    <SidebarGroup className="py-1">
      {section.label ? (
        <>
          <div className="px-2 pt-3 pb-1.5 group-data-[collapsible=icon]:hidden">
            <p
              id={labelId}
              className="truncate text-[11px] leading-4 font-semibold tracking-[0.08em] text-sidebar-foreground/80 uppercase"
            >
              {t(section.label)}
            </p>
            <div aria-hidden className="mt-1.5 h-px bg-sidebar-border" />
          </div>
          <div
            aria-hidden
            className="mx-auto my-2 hidden h-px w-5 bg-sidebar-border group-data-[collapsible=icon]:block"
          />
        </>
      ) : null}
      <SidebarMenu
        className="gap-0.5"
        aria-labelledby={section.label ? labelId : undefined}
      >
        {section.items.map((item) => (
          <NavLinkItem key={item.label} item={item} pathname={pathname} />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}

/**
 * Kiểu chung của một dòng menu: icon nhạt, mục đang mở có nền và icon màu chủ
 * đạo. Nền khi rê chuột nhạt hơn để không lẫn với mục đang mở.
 */
const itemClass =
  "h-9 gap-2.5 rounded-lg px-2.5 hover:bg-sidebar-accent/50 data-active:hover:bg-sidebar-accent [&>svg]:text-sidebar-foreground/55 data-active:[&>svg]:text-primary hover:[&>svg]:text-sidebar-accent-foreground";

/** Mục phẳng; dùng cho cả menu chính và các mục ở chân sidebar. */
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
          className={cn(
            itemClass,
            "cursor-default text-sidebar-foreground/45 hover:bg-transparent hover:text-sidebar-foreground/45 aria-disabled:pointer-events-auto aria-disabled:opacity-100 [&>svg]:text-sidebar-foreground/35 hover:[&>svg]:text-sidebar-foreground/35",
          )}
        >
          <Icon />
          <span className="flex-1 truncate">{label}</span>
          <PlannedBadge />
        </SidebarMenuButton>
      </SidebarMenuItem>
    );

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={isActiveLink(pathname, item)}
        tooltip={label}
        className={itemClass}
        render={
          <Link
            href={item.href}
            aria-current={ariaCurrent(pathname, item)}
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

function PlannedBadge() {
  const t = useTranslations();
  return (
    <span className="shrink-0 rounded-full border border-sidebar-border px-1.5 py-px text-[10px] leading-4 font-medium text-sidebar-foreground/80">
      {t("shellPlanned")}
    </span>
  );
}
