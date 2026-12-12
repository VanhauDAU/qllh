"use client";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@qllh/ui/components/sheet";

export function TeachingSheet({
  open,
  onClose,
  title,
  finalFocus,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  finalFocus: () => HTMLElement | null;
  children: React.ReactNode;
}) {
  const t = useTranslations();
  return (
    <Sheet
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        showCloseButton={false}
        finalFocus={finalFocus}
        className="gap-0 motion-reduce:transition-none data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
      >
        <SheetHeader className="flex shrink-0 flex-row items-center justify-between gap-3 border-b px-4 py-2 sm:px-6">
          <SheetTitle className="min-w-0 [overflow-wrap:anywhere]">
            {title}
          </SheetTitle>
          <SheetClose
            render={
              <Button
                size="icon"
                variant="ghost"
                className="size-11"
                aria-label={t("modalClose")}
              />
            }
          >
            <X aria-hidden />
          </SheetClose>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
