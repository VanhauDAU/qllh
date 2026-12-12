"use client";

import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { MascotNotice } from "@/features/mascot";
import { useErrorText } from "@/lib/api-client";

export function SubmissionSkeleton() {
  const t = useTranslations();
  return (
    <div className="grid gap-3" aria-busy="true" aria-label={t("loading")}>
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-24 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </div>
  );
}

export function SubmissionLoadError({
  code,
  onRetry,
}: {
  code: string;
  onRetry: () => unknown;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  return (
    <MascotNotice
      variant="error"
      title={
        code === "ASSIGNMENT_NOT_FOUND"
          ? t("m05SubmissionsNoAssignment")
          : errorText(code)
      }
      action={
        <Button variant="outline" onClick={() => void onRetry()}>
          {t("retry")}
        </Button>
      }
    />
  );
}
