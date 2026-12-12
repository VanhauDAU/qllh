"use client";

import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { useErrorText } from "@/lib/api-client";
import { MascotNotice } from "@/features/mascot";

export function SectionFailure({
  code,
  retry,
}: {
  code: string;
  retry: () => unknown;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  return (
    <MascotNotice
      variant="error"
      density="compact"
      title={errorText(code)}
      action={
        <Button
          variant="outline"
          className="min-h-11"
          onClick={() => void retry()}
        >
          {t("retry")}
        </Button>
      }
    />
  );
}

export function SectionLoading({ rows = 1 }: { rows?: number }) {
  const t = useTranslations();
  return (
    <div className="grid gap-2" role="status" aria-busy="true">
      <span className="sr-only">{t("mascot.loading.default")}</span>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton
          key={index}
          aria-hidden
          className="h-16 w-full motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}
