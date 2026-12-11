"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId } from "react";
import { useTranslations } from "next-intl";
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@qllh/ui/components/sidebar";
import { cn } from "@qllh/ui/lib/utils";
import {
  isActiveHref,
  isActiveLink,
  type NavLink,
  type NavSection,
  type PortalNavigation,
} from "../navigation";

/**
 * Menu chính chia nhóm, mọi mục luôn hiện (không phải mở/đóng): mỗi nhóm có
 * chữ nhỏ phía trên và đường kẻ bên dưới. Khi sidebar thu về dạng icon, nhãn
 * nhóm ẩn đi, chỉ còn đường kẻ ngắn phân cách.
 */
export function PortalNav({ navigation }: { navigation: PortalNavigation }) {
  const pathname = usePathname();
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

/** Kiểu chung của một dòng menu: icon nhạt, mục đang mở có nền và icon màu chủ đạo. */
const itemClass =
  "h-9 gap-2.5 rounded-lg px-2.5 [&>svg]:text-sidebar-foreground/55 data-active:[&>svg]:text-primary hover:[&>svg]:text-sidebar-accent-foreground";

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

  const active = isActiveLink(pathname, item);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        className={itemClass}
        render={
          <Link
            href={item.href}
            aria-current={
              isActiveHref(pathname, item.href)
                ? "page"
                : active
                  ? "true"
                  : undefined
            }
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
