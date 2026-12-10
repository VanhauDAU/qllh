"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { LayoutDashboard, RotateCcw } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";

/**
 * Lỗi khi dựng một trang bên trong cổng. Đặt ở `(shell)/error.tsx` nên khung
 * cổng (thanh bên, thanh tab điện thoại) vẫn còn — người dùng không bị đẩy ra
 * trang lỗi gốc toàn màn hình và vẫn đi sang mục khác được.
 */
export function PortalError({
  error,
  reset,
  homeHref,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  homeHref: string;
}) {
  const t = useTranslations();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <MascotNotice
      variant="error"
      title={t("portalErrorTitle")}
      description={t("portalErrorHint")}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button className="min-h-11" onClick={reset}>
            <RotateCcw aria-hidden />
            {t("retry")}
          </Button>
          <Link
            href={homeHref}
            className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
          >
            <LayoutDashboard aria-hidden />
            {t("navOverview")}
          </Link>
        </div>
      }
    />
  );
}
