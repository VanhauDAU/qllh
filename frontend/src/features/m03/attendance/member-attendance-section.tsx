"use client";
import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { apiRequest, useErrorText, useIdempotencyKey } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import type { MemberSectionProps } from "../shared/coming";
import { StatusBadge, type Mark } from "./status";
type Lesson = {
  id: string;
  code: string;
  startsAt: string;
  status: string;
  timezone: string;
};
type Schedule = { now: string; lessons: Lesson[] };
type Result = {
  id: string;
  lessonId: string;
  status: Mark;
  recordedAt: string;
  studentNote: string | null;
  voidedAt: string | null;
  eligible: boolean;
  canDispute: boolean;
  /** Mới nhất trước (API sắp theo `createdAt` giảm dần). */
  disputes: { id: string; status: string; response: string | null }[];
};
type Absence = {
  id: string;
  code: string;
  lessonId: string;
  status: string;
  reason: string | null;
  rejectReason: string | null;
  needsReconfirm: boolean;
  version: number;
};
/**
 * Lịch, kết quả điểm danh và báo vắng của một lớp học viên. Cache theo URL
 * (dùng chung với tab Lịch học): đổi qua lại giữa các tab hiện ngay rồi làm
 * mới ngầm.
 */
function useMemberData(membershipId: string) {
  const errorText = useErrorText();
  const id = encodeURIComponent(membershipId);
  const lessonsQuery = useApiQuery<Schedule>(
    `/api/m03/me/lessons?membershipId=${id}`,
  );
  const resultsQuery = useApiQuery<Result[]>(
    `/api/m03/me/attendance?membershipId=${id}`,
  );
  const absencesQuery = useApiQuery<Absence[]>(
    `/api/m03/me/absences?membershipId=${id}`,
  );
  const queries = [lessonsQuery, resultsQuery, absencesQuery];
  const failed = queries.find((query) => !query.data && query.error)?.error;
  const load = () => Promise.all(queries.map((query) => query.refetch()));
  // Realtime (ADR 0012): kết quả điểm danh, báo vắng, lịch đổi → tải lại.
  useLiveRefresh(["attendance", "absences", "schedule"], load);
  return {
    lessons: lessonsQuery.data ?? null,
    results: resultsQuery.data ?? null,
    absences: absencesQuery.data ?? null,
    error: failed ? errorText(failed.code) : null,
    load,
  };
}
function LoadingError({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  const t = useTranslations();
  return error ? (
    <MascotNotice
      variant="error"
      title={t("m03AttendanceError")}
      description={error}
      action={<Button onClick={onRetry}>{t("m03AttendanceRetry")}</Button>}
    />
  ) : (
    <MascotLoader active layout="block" />
  );
}
export function MemberAttendanceSection({ membershipId }: MemberSectionProps) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const { lessons, results, error, load } = useMemberData(membershipId);
  const [disputeId, setDisputeId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const valid = useMemo(
    () =>
      results?.filter(
        (r) =>
          !r.voidedAt &&
          r.eligible &&
          lessons?.lessons.find((l) => l.id === r.lessonId)?.status !==
            "CANCELLED",
      ) ?? [],
    [results, lessons],
  );
  const rate = valid.length
    ? Math.round(
        (valid.filter((r) => r.status === "PRESENT" || r.status === "LATE")
          .length *
          10000) /
          valid.length,
      ) / 100
    : null;
  async function submitDispute() {
    if (!disputeId) return;
    const r = await apiRequest("/api/m03/me/disputes", {
      body: { membershipId, attendanceId: disputeId, body },
    });
    if (!r.ok) {
      toast.error(errorText(r.code));
      return;
    }
    setDisputeId(null);
    setBody("");
    toast.success(t("m03AttendanceSaved"));
    void load();
  }
  async function withdrawDispute(id: string) {
    const r = await apiRequest(`/api/m03/me/disputes/${id}/withdraw`, {
      body: { membershipId },
    });
    if (!r.ok) {
      toast.error(errorText(r.code));
      void load();
      return;
    }
    toast.success(t("m03AttendanceDisputeWithdrawDone"));
    void load();
  }
  if (!lessons || !results)
    return <LoadingError error={error} onRetry={() => void load()} />;
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border bg-linear-to-br from-primary/12 to-card p-5">
        <p className="text-sm text-muted-foreground">
          {t("m03AttendanceRate")}
        </p>
        <p className="text-3xl font-semibold">
          {rate === null
            ? t("m03AttendanceNoRate")
            : `${format.number(rate, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`}
        </p>
        <p className="text-sm text-muted-foreground">
          {
            valid.filter((r) => r.status === "PRESENT" || r.status === "LATE")
              .length
          }
          /{valid.length}
        </p>
      </div>
      <DataPanel title={t("m03AttendanceTitle")}>
        {!valid.length ? (
          <EmptyState
            mascot="empty"
            title={t("m03AttendanceNoRate")}
            description={t("m03AttendanceNoDataHint")}
          />
        ) : (
          <div className="divide-y">
            {valid.map((r) => {
              const lesson = lessons.lessons.find((l) => l.id === r.lessonId);
              const latest = r.disputes[0];
              const open = latest?.status === "OPEN";
              return (
                <div
                  key={r.id}
                  className="flex flex-wrap items-start justify-between gap-3 p-4"
                >
                  <div className="space-y-1">
                    <p className="font-medium">
                      {lesson?.code ?? ""} ·{" "}
                      {lesson
                        ? format.dateTime(new Date(lesson.startsAt), {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: lesson.timezone,
                          })
                        : ""}
                    </p>
                    <StatusBadge status={r.status} />
                    {r.studentNote && (
                      <p className="text-sm">{r.studentNote}</p>
                    )}
                    {latest ? (
                      <p
                        className={cn(
                          "text-sm",
                          open
                            ? "font-medium text-amber-700 dark:text-amber-300"
                            : "text-muted-foreground",
                        )}
                      >
                        {open
                          ? t("m03AttendanceDisputePending")
                          : latest.status === "WITHDRAWN"
                            ? t("m03AttendanceDisputeWithdrawn")
                            : latest.response
                              ? t("m03AttendanceTeacherReply", {
                                  response: latest.response,
                                })
                              : null}
                      </p>
                    ) : null}
                    {!r.canDispute && !open && (
                      <p className="text-sm text-muted-foreground">
                        {t("m03AttendanceDisputeExpired")}
                      </p>
                    )}
                  </div>
                  {open ? (
                    <Button
                      variant="outline"
                      onClick={() => void withdrawDispute(latest.id)}
                    >
                      {t("m03AttendanceDisputeWithdraw")}
                    </Button>
                  ) : r.canDispute ? (
                    <Button
                      variant="outline"
                      onClick={() => setDisputeId(r.id)}
                    >
                      {t("m03AttendanceOpenDispute")}
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </DataPanel>
      {disputeId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="font-semibold">{t("m03AttendanceDispute")}</h2>
            <Textarea
              aria-label={t("m03AttendanceDisputeBody")}
              placeholder={t("m03AttendanceDisputeBody")}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDisputeId(null)}>
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={!body.trim()}
                onClick={() => void submitDispute()}
              >
                {t("m03AttendanceOpenDispute")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
export function MemberAbsencesSection({ membershipId }: MemberSectionProps) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const idempotency = useIdempotencyKey();
  const { lessons, absences, error, load } = useMemberData(membershipId);
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<Absence | null>(null);
  const [sending, setSending] = useState(false);
  const available = useMemo(
    () =>
      lessons?.lessons.filter(
        (l) =>
          l.status === "SCHEDULED" &&
          new Date(l.startsAt).getTime() > new Date(lessons.now).getTime() &&
          !absences?.some(
            (a) =>
              a.lessonId === l.id &&
              (a.status === "PENDING" || a.status === "APPROVED"),
          ),
      ) ?? [],
    [lessons, absences],
  );
  const notify = (ok: boolean, code = "", text = t("m03AttendanceSaved")) =>
    ok ? toast.success(text) : toast.error(errorText(code));
  async function submit() {
    setSending(true);
    const body = { membershipId, lessonIds: selected, reason };
    const r = await apiRequest("/api/m03/me/absences", {
      body,
      idempotencyKey: idempotency.keyFor(body),
    });
    setSending(false);
    notify(r.ok, r.ok ? "" : r.code, t("m03AttendanceAbsenceSent"));
    if (r.ok) {
      idempotency.reset();
      setSelected([]);
      setReason("");
      void load();
    }
  }
  async function editAbsence() {
    if (!editing) return;
    const r = await apiRequest(`/api/m03/me/absences/${editing.id}`, {
      method: "PATCH",
      body: {
        membershipId,
        expectedVersion: editing.version,
        reason,
      },
    });
    notify(r.ok, r.ok ? "" : r.code);
    if (r.ok) {
      setEditing(null);
      setReason("");
      void load();
    }
  }
  async function reconfirmAbsence(row: Absence) {
    const r = await apiRequest(`/api/m03/me/absences/${row.id}/reconfirm`, {
      body: { membershipId, expectedVersion: row.version },
    });
    notify(r.ok, r.ok ? "" : r.code);
    if (r.ok) void load();
  }
  async function withdrawAbsence(row: Absence) {
    const r = await apiRequest(`/api/m03/me/absences/${row.id}/withdraw`, {
      body: {
        membershipId,
        expectedVersion: row.version,
      },
    });
    notify(r.ok, r.ok ? "" : r.code);
    if (r.ok) void load();
  }
  if (!lessons || !absences)
    return <LoadingError error={error} onRetry={() => void load()} />;
  const label = (s: string) =>
    t(
      s === "PENDING"
        ? "m03AttendanceAbsencePending"
        : s === "APPROVED"
          ? "m03AttendanceAbsenceApproved"
          : s === "REJECTED"
            ? "m03AttendanceAbsenceRejected"
            : s === "WITHDRAWN"
              ? "m03AttendanceAbsenceWithdrawn"
              : "m03AttendanceAbsenceCancelled",
    );
  return (
    <div className="space-y-5">
      <DataPanel
        title={t("m03AttendanceSubmitAbsence")}
        description={t("m03AttendanceAbsenceSelect")}
      >
        <div className="space-y-4 p-4">
          {available.length ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {available.map((l) => (
                <label
                  key={l.id}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/50",
                    selected.includes(l.id) && "border-primary/50 bg-primary/5",
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selected.includes(l.id)}
                    onChange={(event) =>
                      setSelected((prev) =>
                        event.target.checked
                          ? [...prev, l.id].slice(0, 10)
                          : prev.filter((id) => id !== l.id),
                      )
                    }
                  />
                  <span>
                    {l.code} ·{" "}
                    {format.dateTime(new Date(l.startsAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: l.timezone,
                    })}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("m03AttendanceAbsenceNoUpcoming")}
            </p>
          )}
          {available.length > 0 && (
            <>
              <Textarea
                aria-label={t("m03AttendanceAbsenceReason")}
                placeholder={t("m03AttendanceAbsenceReason")}
                maxLength={1000}
                value={editing ? "" : reason}
                onChange={(event) => setReason(event.target.value)}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  disabled={sending || !selected.length || !reason.trim()}
                  onClick={() => void submit()}
                >
                  {sending
                    ? t("m03AttendanceSending")
                    : `${t("m03AttendanceSubmitAbsence")} (${selected.length})`}
                </Button>
                {(!selected.length || !reason.trim()) && (
                  <p className="text-xs text-muted-foreground">
                    {t("m03AttendanceAbsenceHint")}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </DataPanel>
      <DataPanel title={t("m03AttendanceAbsences")}>
        {!absences.length ? (
          <EmptyState mascot="empty" title={t("m03AttendanceAbsenceEmpty")} />
        ) : (
          <div className="divide-y">
            {absences.map((a) => {
              const l = lessons.lessons.find((x) => x.id === a.lessonId);
              return (
                <div
                  key={a.id}
                  className="flex flex-wrap items-start justify-between gap-3 p-4"
                >
                  <div>
                    <p className="font-medium">
                      {a.code} · {l?.code ?? ""}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {l
                        ? format.dateTime(new Date(l.startsAt), {
                            dateStyle: "medium",
                            timeStyle: "short",
                            timeZone: l.timezone,
                          })
                        : ""}{" "}
                      · {label(a.status)}
                    </p>
                    <p className="mt-1 text-sm">{a.reason}</p>
                    {a.rejectReason && (
                      <p className="text-sm">{a.rejectReason}</p>
                    )}
                    {a.needsReconfirm && (
                      <div className="space-y-1">
                        <p className="text-sm text-amber-700 dark:text-amber-300">
                          {t("m03AttendanceReconfirm")}
                        </p>
                        <Button
                          variant="outline"
                          onClick={() => void reconfirmAbsence(a)}
                        >
                          {t("m03AttendanceReconfirmAction")}
                        </Button>
                      </div>
                    )}
                  </div>
                  {a.status === "PENDING" && (
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setEditing(a);
                          setReason(a.reason ?? "");
                        }}
                      >
                        {t("m03AttendanceEditAbsence")}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => void withdrawAbsence(a)}
                      >
                        {t("m03AttendanceWithdrawAbsence")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </DataPanel>
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="font-semibold">
              {t("m03AttendanceEditAbsence")} · {editing.code}
            </h2>
            <Textarea
              aria-label={t("m03AttendanceAbsenceReason")}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setEditing(null);
                  setReason("");
                }}
              >
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={!reason.trim()}
                onClick={() => void editAbsence()}
              >
                {t("m03AttendanceEditAbsence")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
