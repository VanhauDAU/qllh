"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@qllh/ui/components/breadcrumb";
import { portalPaths, toPortalPath, type PortalKey } from "../paths";
import { findActiveTrail, portalNavigation } from "../navigation";
import { portalLongLabel } from "./portal-labels";

/** Tiêu đề trang và đường dẫn, suy ra từ cấu hình menu của cổng. */
export function PageTitle({ portal }: { portal: PortalKey }) {
  const t = useTranslations();
  const pathname = toPortalPath(portal, usePathname());
  const { section, parent, item } = findActiveTrail(
    portalNavigation[portal],
    pathname,
  );
  const portalLabel = t(portalLongLabel[portal]);
  const title = item ? t(item.label) : portalLabel;

  return (
    <div className="grid min-w-0 flex-1 gap-0.5">
      <Breadcrumb aria-label={t("shellBreadcrumb")} className="hidden md:block">
        <BreadcrumbList className="gap-1 text-xs sm:gap-1">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href={portalPaths[portal]} />}>
              {portalLabel}
            </BreadcrumbLink>
          </BreadcrumbItem>
          {section?.label ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>{t(section.label)}</BreadcrumbItem>
            </>
          ) : null}
          {parent?.href ? (
            <>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbLink render={<Link href={parent.href} />}>
                  {t(parent.label)}
                </BreadcrumbLink>
              </BreadcrumbItem>
            </>
          ) : null}
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="text-muted-foreground">
              {title}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      <p className="truncate text-[15px] leading-tight font-semibold">
        {title}
      </p>
    </div>
  );
}
