"use client";

import { useTranslations } from "next-intl";
import { LogOut, Monitor, Smartphone, Tablet } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import { apiRequest } from "@/lib/api-client";
import { FormStatusAlert, useFormSubmit } from "./form-status";

export type SessionRow = {
  id: string;
  device: string;
  browser: string;
  operatingSystem: string;
  lastActiveLabel: string;
  current: boolean;
};

const icons = { Mobile: Smartphone, Tablet, Desktop: Monitor } as const;

/** Tối đa 5 phiên; người dùng thu hồi thiết bị lạ ngay tại đây. */
export function SessionsList({ sessions }: { sessions: SessionRow[] }) {
  const t = useTranslations();
  const { pending, status, run } = useFormSubmit();
  return (
    <div className="grid gap-3 p-4">
      {sessions.length ? (
        <ul className="divide-y rounded-lg border">
          {sessions.map((session) => {
            const Icon = icons[session.device as keyof typeof icons] ?? Monitor;
            return (
              <li
                key={session.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon className="size-5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {session.browser} · {session.operatingSystem}
                      {session.current ? (
                        <Badge variant="secondary">{t("sessionCurrent")}</Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("sessionLastActive", {
                        date: session.lastActiveLabel,
                      })}
                    </p>
                  </div>
                </div>
                {session.current ? null : (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={pending}
                    onClick={() =>
                      void run(
                        () =>
                          apiRequest("/api/m01/sessions", {
                            method: "DELETE",
                            body: { sessionId: session.id },
                          }),
                        t("sessionRevoked"),
                      )
                    }
                  >
                    <LogOut />
                    {t("accountSessionRevoke")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("accountNoDevices")}</p>
      )}
      <FormStatusAlert status={status} />
    </div>
  );
}
