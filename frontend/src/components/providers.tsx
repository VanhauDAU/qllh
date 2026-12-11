"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { setToastSoundEnabled, Toaster } from "@qllh/ui/components/sonner";
import { useSoundPref } from "@/features/sound/prefs";
export function Providers({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30000, retry: 1 } },
      }),
  );
  // Tiếng toast theo cài đặt âm thanh trên thiết bị (ADR 0012).
  const [toastSound] = useSoundPref("toasts");
  useEffect(() => setToastSoundEnabled(toastSound), [toastSound]);
  return (
    <QueryClientProvider client={client}>
      {children}
      <Toaster
        containerAriaLabel={t("notifications")}
        toastOptions={{ closeButtonAriaLabel: t("modalClose") }}
      />
    </QueryClientProvider>
  );
}
