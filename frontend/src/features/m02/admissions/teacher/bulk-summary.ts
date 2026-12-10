"use client";

import { useTranslations } from "next-intl";
import { toast } from "@qllh/ui/components/sonner";

/** Tóm tắt kết quả từng dòng của thao tác hàng loạt bằng một toast. */
export function useBulkSummary() {
  const t = useTranslations();
  return (results: { outcome: string }[]) => {
    const counts = new Map<string, number>();
    for (const row of results)
      counts.set(row.outcome, (counts.get(row.outcome) ?? 0) + 1);
    const parts = [...counts].map(([outcome, count]) => {
      const key = `m02AdmissionsOutcome_${outcome}`;
      return `${t.has(key) ? t(key) : outcome}: ${count}`;
    });
    const failed = results.some(
      (row) =>
        !["ISSUED", "ADDED", "CREATED", "WAITLISTED", "REJECTED"].includes(
          row.outcome,
        ),
    );
    (failed ? toast.warning : toast.success)(parts.join(" · "), {
      duration: 8000,
    });
  };
}
