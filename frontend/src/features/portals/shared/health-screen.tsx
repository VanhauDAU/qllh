"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";
import { Button } from "@qllh/ui";

export function HealthScreen() {
  const t = useTranslations();
  const [checks, setChecks] = useState<Record<string, string> | null>(null);
  const load = useCallback(async () => {
    const response = await fetch("/api/m01/admin/health", {
      cache: "no-store",
    });
    const body = await response.json();
    setChecks(body.data ?? null);
    if (!response.ok) toast.error(t("error"));
  }, [t]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <header className="portal-page-heading">
        <h1>{t("navHealth")}</h1>
      </header>
      <Button variant="secondary" onClick={() => void load()}>
        {t("retry")}
      </Button>
      <section className="portal-panel">
        {checks ? (
          <ul className="portal-list">
            {Object.entries(checks).map(([name, status]) => (
              <li key={name}>
                <strong>{name}</strong>
                <span>
                  {status === "ready"
                    ? t("healthReady")
                    : status === "not_deployed"
                      ? t("healthNotDeployed")
                      : t("healthUnavailable")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p>{t("dashboardEmpty")}</p>
        )}
      </section>
    </>
  );
}
