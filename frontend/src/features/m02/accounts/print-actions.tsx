"use client";

import { useTranslations } from "next-intl";
import { ArrowLeft, Printer } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";

/** Thanh thao tác của trang in phiếu (ẩn khi in). */
export function PrintActions({ backHref }: { backHref: string }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <a href={backHref} className={buttonVariants({ variant: "outline" })}>
        <ArrowLeft aria-hidden />
        {t("m02AccountsPrintBack")}
      </a>
      <Button type="button" onClick={() => window.print()}>
        <Printer aria-hidden />
        {t("m02AccountsPrintButton")}
      </Button>
    </div>
  );
}
