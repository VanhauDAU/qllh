"use client";

import { isLessonPage } from "@/features/teaching/links";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Menu } from "lucide-react";
import { useSidebar } from "@qllh/ui/components/sidebar";
import { cn } from "@qllh/ui/lib/utils";
import { toPortalPath, type PortalKey } from "../paths";
import { isActiveHref, mobileTabs, portalNavigation } from "../navigation";

const tabClass =
  "flex flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium outline-none focus-visible:text-primary";
const iconClass =
  "flex h-7 w-12 items-center justify-center rounded-full transition-colors [&_svg]:size-5";

const tabBarLabel = {
  teacher: "portalTeacherLong",
  student: "portalStudentLong",
} as const;

/**
 * Thanh điều hướng dưới cùng trên điện thoại: các trang dùng hằng ngày một chạm
 * là tới, phần còn lại nằm trong "Thêm" (mở menu đầy đủ).
 */
export function PortalTabBar({
  portal,
}: {
  portal: Exclude<PortalKey, "admin">;
}) {
  const t = useTranslations();
  const pathname = toPortalPath(portal, usePathname());
  const { setOpenMobile } = useSidebar();
  const tabs = mobileTabs(portalNavigation[portal]);
  if (portal === "teacher" && isLessonPage(pathname)) return null;

  return (
    <nav
      data-portal-tabs
      aria-label={t(tabBarLabel[portal])}
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul
        className="mx-auto grid max-w-md"
        style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, 1fr)` }}
      >
        {tabs.map((tab) => {
          const active = isActiveHref(pathname, tab.href);
          const Icon = tab.icon;
          return (
            <li key={tab.label}>
              <Link
                href={tab.href!}
                aria-current={active ? "page" : undefined}
                className={cn(
                  tabClass,
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <span className={cn(iconClass, active && "bg-accent")}>
                  <Icon aria-hidden />
                </span>
                {t(tab.label)}
              </Link>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            onClick={() => setOpenMobile(true)}
            className={cn(tabClass, "w-full text-muted-foreground")}
          >
            <span className={iconClass}>
              <Menu aria-hidden />
            </span>
            {t("shellMore")}
          </button>
        </li>
      </ul>
    </nav>
  );
}
