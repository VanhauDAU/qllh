import { isLessonPage } from "@/features/teaching/links";
import { portalPaths, type PortalKey } from "../paths";
import { adminNavigation } from "./admin";
import { studentNavigation } from "./student";
import { teacherNavigation } from "./teacher";
import type { NavLink, NavSection, PortalNavigation } from "./types";

export type {
  NavLink,
  NavSection,
  NavSubpage,
  PortalNavigation,
} from "./types";

export const portalNavigation: Record<PortalKey, PortalNavigation> = {
  admin: adminNavigation,
  teacher: teacherNavigation,
  student: studentNavigation,
};

/** Trang chủ cổng chỉ khớp chính xác; các trang khác khớp cả trang con. */
export function isActiveHref(pathname: string, href: string | undefined) {
  if (!href) return false;
  if (href === "/giaovien/lich-day" && isLessonPage(pathname)) return true;
  const isPortalHome = Object.values(portalPaths).includes(
    href as (typeof portalPaths)[PortalKey],
  );
  return isPortalHome
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** Mục sáng khi đang ở chính nó hoặc một trang con được gom vào nó. */
export function isActiveLink(pathname: string, link: NavLink) {
  return (
    isActiveHref(pathname, link.href) ||
    !!link.subpages?.some((page) => isActiveHref(pathname, page.href))
  );
}

/** Mọi mục theo thứ tự hiển thị: menu chính, chân sidebar, menu tài khoản. */
export function allLinks(navigation: PortalNavigation): NavLink[] {
  return [
    ...navigation.sections.flatMap((section) => section.items),
    ...navigation.footer,
    ...navigation.account,
  ];
}

/**
 * Nhóm, mục cha và trang đang mở theo URL, dùng cho tiêu đề và breadcrumb.
 * `item` là thứ đang hiển thị; `parent` có khi đang ở trang con của một mục.
 */
export function findActiveTrail(
  navigation: PortalNavigation,
  pathname: string,
): { section?: NavSection; parent?: NavLink; item?: NavLink } {
  const sectionOf = (link: NavLink) =>
    navigation.sections.find(
      (section) => section.label && section.items.includes(link),
    );
  for (const link of allLinks(navigation)) {
    if (isActiveHref(pathname, link.href))
      return { section: sectionOf(link), item: link };
    const page = link.subpages?.find((sub) => isActiveHref(pathname, sub.href));
    if (page)
      return {
        section: sectionOf(link),
        parent: link,
        item: { label: page.label, icon: link.icon, href: page.href },
      };
  }
  return {};
}

export function mobileTabs(navigation: PortalNavigation): NavLink[] {
  return allLinks(navigation).filter((link) => link.mobile && link.href);
}
