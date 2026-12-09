"use client";
import { useCallback, useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
type Absence = {
  id: string;
  code: string;
  status: string;
  version: number;
  reason: string | null;
  needsReconfirm: boolean;
  lesson: { code: string; startsAt: string; classroom: { name: string } };
  membership: { student: { code: string; user: { name: string } | null } };
};
type Dispute = {
  id: string;
  status: string;
  body: string;
  attendance: {
    status: string;
    roster: {
      membership: { student: { code: string; user: { name: string } | null } };
    };
  };
};
export function AbsenceReviewPanel({
  classId,
  onChanged,
}: {
  classId?: string;
  onChanged?: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [rows, setRows] = useState<Absence[] | null>(null);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Absence | null>(null);
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [selectedDispute, setSelectedDispute] = useState<Dispute | null>(null);
  const [response, setResponse] = useState("");
  const load = useCallback(async () => {
    const [a, d] = await Promise.all([
      apiRequest<Absence[]>(
        `/api/m03/absences${classId ? `?classId=${encodeURIComponent(classId)}` : ""}`,
      ),
      apiRequest<Dispute[]>("/api/m03/disputes"),
    ]);
    if (a.ok) {
      setRows(a.data);
      setError(null);
    } else setError(errorText(a.code));
    if (d.ok) setDisputes(d.data);
  }, [classId, errorText]);
  useEffect(() => {
    void load();
  }, [load]);
  async function review() {
    if (!selected) return;
    const r = await apiRequest(`/api/m03/absences/${selected.id}/review`, {
      body: {
        expectedVersion: selected.version,
        decision,
        rejectReason: decision === "REJECTED" ? reason : undefined,
        reason: selected.status !== "PENDING" ? reason : undefined,
      },
    });
    if (!r.ok) {
      setMessage(errorText(r.code));
      return;
    }
    setSelected(null);
    setReason("");
    setMessage(t("m03AttendanceSaved"));
    await load();
    onChanged?.();
  }
  async function resolve(changed: boolean) {
    if (!selectedDispute) return;
    const r = await apiRequest(
      `/api/m03/disputes/${selectedDispute.id}/resolve`,
      {
        body: { changed, response },
      },
    );
    if (!r.ok) {
      setMessage(errorText(r.code));
      return;
    }
    setSelectedDispute(null);
    setResponse("");
    await load();
    onChanged?.();
  }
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
  const pending = rows.filter(
    (r) => r.status === "PENDING" || r.needsReconfirm,
  );
  const openDisputes = disputes.filter((d) => d.status === "OPEN");
  return (
    <div className="space-y-4">
      <DataPanel
        title={`${t("m03AttendanceAbsencesPending")} (${pending.length})`}
      >
        {pending.length ? (
          <div className="divide-y">
            {pending.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div>
                  <p className="font-medium">
                    {r.membership.student.user?.name ??
                      r.membership.student.code}{" "}
                    · {r.lesson.classroom.name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {r.code} · {r.lesson.code} ·{" "}
                    {format.dateTime(new Date(r.lesson.startsAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </p>
                  <p className="mt-1 text-sm">{r.reason}</p>
                  {r.needsReconfirm && (
                    <p className="text-sm text-amber-700 dark:text-amber-300">
                      {t("m03AttendanceReconfirm")}
                    </p>
                  )}
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setSelected(r);
                    setDecision("APPROVED");
                  }}
                >
                  {t("m03AttendanceApproveAbsence")}
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState mascot="empty" title={t("m03AttendanceNoTasks")} />
        )}
      </DataPanel>
      {!classId && (
        <DataPanel
          title={`${t("m03AttendanceDisputesOpen")} (${openDisputes.length})`}
        >
          {openDisputes.length ? (
            <div className="divide-y">
              {openDisputes.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                >
                  <div>
                    <p className="font-medium">
                      {d.attendance.roster.membership.student.user?.name ??
                        d.attendance.roster.membership.student.code}
                    </p>
                    <p className="text-sm">{d.body}</p>
                  </div>
                  <Button
                    variant="outline"
                    onClick={() => setSelectedDispute(d)}
                  >
                    {t("m03AttendanceResolve")}
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState mascot="empty" title={t("m03AttendanceNoTasks")} />
          )}
        </DataPanel>
      )}
      {message && <p role="status">{message}</p>}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="text-lg font-semibold">
              {selected.membership.student.user?.name ??
                selected.membership.student.code}{" "}
              · {selected.code}
            </h2>
            <p className="text-sm">{selected.reason}</p>
            <div className="flex gap-2">
              <Button
                variant={decision === "APPROVED" ? "default" : "outline"}
                onClick={() => setDecision("APPROVED")}
              >
                {t("m03AttendanceApproveAbsence")}
              </Button>
              <Button
                variant={decision === "REJECTED" ? "default" : "outline"}
                onClick={() => setDecision("REJECTED")}
              >
                {t("m03AttendanceRejectAbsence")}
              </Button>
            </div>
            {decision === "REJECTED" && (
              <p className="text-sm text-muted-foreground">
                {t("m03AttendanceRejectHint")}
              </p>
            )}
            {(decision === "REJECTED" || selected.status !== "PENDING") && (
              <Textarea
                aria-label={
                  decision === "REJECTED"
                    ? t("m03AttendanceRejectReason")
                    : t("m03AttendanceCorrectionReason")
                }
                placeholder={
                  decision === "REJECTED"
                    ? t("m03AttendanceRejectReason")
                    : t("m03AttendanceCorrectionReason")
                }
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setSelected(null)}>
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={
                  (decision === "REJECTED" || selected.status !== "PENDING") &&
                  !reason.trim()
                }
                onClick={() => void review()}
              >
                {t(
                  decision === "APPROVED"
                    ? "m03AttendanceApproveAbsence"
                    : "m03AttendanceRejectAbsence",
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
      {selectedDispute && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="font-semibold">{t("m03AttendanceResolve")}</h2>
            <p className="text-sm">{selectedDispute.body}</p>
            <Textarea
              aria-label={t("m03AttendanceResolve")}
              value={response}
              onChange={(event) => setResponse(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => setSelectedDispute(null)}
              >
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={!response.trim()}
                onClick={() => void resolve(false)}
              >
                {t("m03AttendanceResolveUnchanged")}
              </Button>
              <Button
                disabled={!response.trim()}
                onClick={() => void resolve(true)}
              >
                {t("m03AttendanceResolveChanged")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
