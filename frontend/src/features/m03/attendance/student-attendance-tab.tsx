"use client";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { StatusBadge, type Mark } from "./status";
type Row = {
  id: string;
  status: Mark;
  recordedAt: string;
  startsAt: string;
  lessonCode: string;
  lessonStatus: string;
  className: string;
};
export function StudentAttendanceTab({ studentId }: { studentId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const r = await apiRequest<Row[]>(
      `/api/m03/attendance/students/${studentId}`,
    );
    if (r.ok) {
      setRows(r.data);
      setError(null);
    } else setError(errorText(r.code));
  }, [studentId, errorText]);
  useEffect(() => {
    void load();
  }, [load]);
  if (error)
    return (
      <MascotNotice
        variant="error"
        title={t("m03AttendanceError")}
        description={error}
        action={
          <Button onClick={() => void load()}>{t("m03AttendanceRetry")}</Button>
        }
      />
    );
  if (!rows) return <MascotLoader active layout="block" />;
  return (
    <DataPanel title={t("m03AttendanceTitle")}>
      {rows.length ? (
        <div className="divide-y">
          {rows.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4"
            >
              <div>
                <p className="font-medium">
                  {r.className} · {r.lessonCode}
                </p>
                <p className="text-sm text-muted-foreground">
                  {format.dateTime(new Date(r.startsAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </p>
              </div>
              <StatusBadge status={r.status} />
            </div>
          ))}
        </div>
      ) : (
        <EmptyState mascot="empty" title={t("m03AttendanceNoRate")} />
      )}
    </DataPanel>
  );
}
