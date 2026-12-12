"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";

export function HomeDocumentsRetry() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11"
      disabled={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {t("retry")}
    </Button>
  );
}
