import { portalPaths, type PortalKey } from "../paths";
import { adminNavigation } from "./admin";
import { studentNavigation } from "./student";
import { teacherNavigation } from "./teacher";
import type { NavEntry, NavGroup, NavLink, PortalNavigation } from "./types";

export type { NavEntry, NavGroup, NavLink, PortalNavigation } from "./types";

export const portalNavigation: Record<PortalKey, PortalNavigation> = {
  admin: adminNavigation,
  teacher: teacherNavigation,
  student: studentNavigation,
};

/** Trang chủ cổng chỉ khớp chính xác; các trang khác khớp cả trang con. */
export function isActiveHref(pathname: string, href: string | undefined) {
  if (!href) return false;
  const isPortalHome = Object.values(portalPaths).includes(
    href as (typeof portalPaths)[PortalKey],
  );
  return isPortalHome
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

export function groupHasActive(group: NavGroup, pathname: string) {
  return group.items.some((item) => isActiveHref(pathname, item.href));
}

/** Nhóm và mục đang mở theo URL, dùng cho menu, tiêu đề và breadcrumb. */
export function findActiveTrail(
  navigation: PortalNavigation,
  pathname: string,
): { group?: NavGroup; item?: NavLink } {
  for (const entry of navigation.main) {
    if (entry.type === "link") {
      if (isActiveHref(pathname, entry.href)) return { item: entry };
      continue;
    }
    const item = entry.items.find((child) =>
      isActiveHref(pathname, child.href),
    );
    if (item) return { group: entry, item };
  }
  const item = navigation.secondary.find((link) =>
    isActiveHref(pathname, link.href),
  );
  return item ? { item } : {};
}

export function mobileTabs(navigation: PortalNavigation): NavLink[] {
  const links = navigation.main.flatMap((entry: NavEntry) =>
    entry.type === "link" ? [entry] : entry.items,
  );
  return [...links, ...navigation.secondary].filter(
    (link) => link.mobile && link.href,
  );
}
