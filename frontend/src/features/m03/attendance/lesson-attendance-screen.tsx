"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { apiRequest, useErrorText } from "@/lib/api-client";
import Link from "next/link";
import { buttonVariants } from "@qllh/ui/components/button";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { MARKS, StatusBadge, StatusChoice, type Mark } from "./status";

type Entry = {
  membershipId: string;
  status: Mark;
  lateMinutes: number | null;
  earlyLeaveMinutes: number | null;
  studentNote: string | null;
  exceptionReason?: string | null;
};
type Roster = {
  membershipId: string;
  studentCode: string;
  studentName: string;
  eligible: boolean;
  ineligibleReason: string | null;
  exceptionReason: string | null;
  absence: { status: string; needsReconfirm: boolean } | null;
  attendance: {
    id: string;
    status: Mark;
    lateMinutes: number | null;
    earlyLeaveMinutes: number | null;
    studentNote: string | null;
    firstRecordedAt: string;
    voidedAt: string | null;
  } | null;
  suggestedStatus: Mark;
};
type Payload = {
  lesson: {
    id: string;
    code: string;
    classId: string;
    startsAt: string;
    timezone: string;
    attendanceVersion: number;
    classroom: { name: string; code: string };
  };
  roster: Roster[];
  draft: {
    payload: Record<string, Entry>;
    basedOnVersion: number;
    updatedAt: string;
  } | null;
};
const defaults = (data: Payload) =>
  Object.fromEntries(
    data.roster.map((r) => [
      r.membershipId,
      {
        membershipId: r.membershipId,
        status: r.suggestedStatus,
        lateMinutes: r.attendance?.lateMinutes ?? null,
        earlyLeaveMinutes: r.attendance?.earlyLeaveMinutes ?? null,
        studentNote: r.attendance?.studentNote ?? null,
        exceptionReason: r.exceptionReason,
      },
    ]),
  ) as Record<string, Entry>;
const meaningful = (entry: Entry) => ({
  membershipId: entry.membershipId,
  status: entry.status,
  lateMinutes: entry.status === "LATE" ? entry.lateMinutes : null,
  earlyLeaveMinutes: entry.earlyLeaveMinutes,
  studentNote: entry.studentNote,
  exceptionReason: entry.exceptionReason || undefined,
});

export function LessonAttendanceScreen({ lessonId }: { lessonId: string }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [data, setData] = useState<Payload | null>(null);
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [base, setBase] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [draftTime, setDraftTime] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [historicalOpen, setHistoricalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState<Payload | null>(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [voidId, setVoidId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const loaded = useRef(false);
  const load = useCallback(
    async (replace = true) => {
      const r = await apiRequest<Payload>(
        `/api/m03/lessons/${lessonId}/attendance`,
      );
      if (!r.ok) {
        setError(errorText(r.code));
        return;
      }
      setError(null);
      if (!replace) {
        setStale(r.data);
        return;
      }
      setData(r.data);
      const next = { ...defaults(r.data), ...(r.data.draft?.payload ?? {}) };
      setEntries(next);
      setBase(JSON.stringify(next));
      setDraftTime(r.data.draft?.updatedAt ?? null);
      loaded.current = true;
    },
    [lessonId, errorText],
  );
  useEffect(() => {
    void load();
  }, [load]);
  const dirty = loaded.current && JSON.stringify(entries) !== base;
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [dirty]);
  const eligible = useMemo(
    () =>
      data?.roster.filter(
        (r) => r.eligible || entries[r.membershipId]?.exceptionReason,
      ) ?? [],
    [data, entries],
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        MARKS.map((s) => [
          s,
          eligible.filter((r) => entries[r.membershipId]?.status === s).length,
        ]),
      ) as Record<Mark, number>,
    [eligible, entries],
  );
  const update = (id: string, patch: Partial<Entry>) =>
    setEntries((prev) => ({ ...prev, [id]: { ...prev[id]!, ...patch } }));
  useEffect(() => {
    if (!dirty || !data || stale) return;
    const timer = window.setTimeout(async () => {
      const result = await apiRequest<{ updatedAt: string }>(
        `/api/m03/lessons/${lessonId}/attendance/draft`,
        {
          method: "PUT",
          body: {
            basedOnVersion: data.lesson.attendanceVersion,
            entries: Object.values(entries).map(meaningful),
          },
        },
      );
      if (result.ok) setDraftTime(result.data.updatedAt);
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [dirty, data, entries, lessonId, stale]);
  function acceptStale() {
    if (!stale) return;
    const latest = defaults(stale);
    setData(stale);
    setBase(JSON.stringify(latest));
    setEntries((previous) => ({ ...latest, ...previous }));
    setStale(null);
  }
  async function save(historicalAdjustment = false) {
    if (!data) return;
    setSaving(true);
    setMessage("");
    const result = await apiRequest<{ attendanceVersion: number }>(
      `/api/m03/lessons/${lessonId}/attendance`,
      {
        body: {
          expectedAttendanceVersion: data.lesson.attendanceVersion,
          entries: eligible.map((r) => meaningful(entries[r.membershipId]!)),
          reason: reason || undefined,
          historicalAdjustment,
        },
      },
    );
    setSaving(false);
    if (!result.ok) {
      if (result.code === "ATTENDANCE_STALE") void load(false);
      else setMessage(errorText(result.code));
      return;
    }
    setMessage(t("m03AttendanceSaved"));
    setReason("");
    await load();
  }
  async function leaveWithDraft() {
    if (!data) return;
    const result = await apiRequest(
      `/api/m03/lessons/${lessonId}/attendance/draft`,
      {
        method: "PUT",
        body: {
          basedOnVersion: data.lesson.attendanceVersion,
          entries: Object.values(entries).map(meaningful),
        },
      },
    );
    if (!result.ok) {
      setMessage(errorText(result.code));
      return;
    }
    setBase(JSON.stringify(entries));
    window.location.href = "/giaovien/lich-day";
  }
  async function voidResult() {
    if (!voidId) return;
    const r = await apiRequest(`/api/m03/attendance/${voidId}/void`, {
      body: { reason: voidReason },
    });
    if (!r.ok) {
      setMessage(errorText(r.code));
      return;
    }
    setVoidId(null);
    setVoidReason("");
    await load();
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
  if (!data) return <MascotLoader active layout="page" />;
  const summary = `${counts.PRESENT} ${t("m03AttendancePresent")} · ${counts.LATE} ${t("m03AttendanceLate")} · ${counts.EXCUSED_ABSENCE} ${t("m03AttendanceExcused")} · ${counts.UNEXCUSED_ABSENCE} ${t("m03AttendanceUnexcused")}`;
  const isOld = data.roster.some(
    (r) =>
      r.attendance &&
      !r.attendance.voidedAt &&
      Date.now() - new Date(r.attendance.firstRecordedAt).getTime() >
        7 * 86400000,
  );
  return (
    <div className="space-y-5 pb-28">
      <div
        onClickCapture={(event) => {
          if (dirty && (event.target as HTMLElement).closest("a")) {
            event.preventDefault();
            setLeaveOpen(true);
          }
        }}
      >
        <Link
          href="/giaovien/lich-day"
          className={buttonVariants({ variant: "outline" })}
        >
          ← {t("m03AttendanceBack")}
        </Link>
      </div>
      <header className="rounded-2xl border bg-linear-to-br from-primary/12 to-card p-5 shadow-xs">
        <p className="text-sm text-muted-foreground">
          {t("m03AttendanceClass")} · {data.lesson.classroom.code}
        </p>
        <h1 className="mt-1 text-2xl font-semibold">
          {t("m03AttendanceLesson")} · {data.lesson.classroom.name}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {data.lesson.code} ·{" "}
          {format.dateTime(new Date(data.lesson.startsAt), {
            dateStyle: "full",
            timeStyle: "short",
            timeZone: data.lesson.timezone,
          })}{" "}
          · {data.lesson.timezone} · {data.roster.length}{" "}
          {t("m03AttendanceStudents")}
        </p>
      </header>
      {data.draft &&
        data.draft.basedOnVersion !== data.lesson.attendanceVersion && (
          <p
            className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm"
            role="alert"
          >
            {t("m03AttendanceDraftStale")}
          </p>
        )}
      {stale && (
        <DataPanel
          title={t("m03AttendanceStale")}
          actions={
            <Button onClick={acceptStale}>{t("m03AttendanceReload")}</Button>
          }
        >
          <div className="space-y-2 p-4 text-sm">
            {stale.roster
              .filter(
                (r) =>
                  r.attendance?.status !==
                  data.roster.find((x) => x.membershipId === r.membershipId)
                    ?.attendance?.status,
              )
              .map((r) => (
                <p key={r.membershipId}>
                  {r.studentName}: {t("m03AttendanceDiff")} ·{" "}
                  {r.attendance ? (
                    <StatusBadge status={r.attendance.status} />
                  ) : (
                    t("m03AttendancePending")
                  )}
                </p>
              ))}
          </div>
        </DataPanel>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">{summary}</p>
        <Button
          variant="outline"
          onClick={() =>
            setEntries((prev) =>
              Object.fromEntries(
                Object.entries(prev).map(([id, e]) => [
                  id,
                  { ...e, status: "PRESENT" as Mark },
                ]),
              ),
            )
          }
        >
          {t("m03AttendanceAllPresent")}
        </Button>
      </div>
      <DataPanel title={t("m03AttendanceStudentList")}>
        <div className="divide-y">
          {data.roster.map((r) => {
            const e = entries[r.membershipId];
            const enabled = r.eligible || !!e?.exceptionReason;
            return (
              <article
                key={r.membershipId}
                className={`space-y-3 p-4 sm:p-5 ${enabled ? "" : "opacity-65"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{r.studentName}</h2>
                    <p className="text-xs text-muted-foreground">
                      {r.studentCode}
                    </p>
                  </div>
                  {r.attendance && !r.attendance.voidedAt && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setVoidId(r.attendance!.id)}
                    >
                      {t("m03AttendanceVoid")}
                    </Button>
                  )}
                </div>
                {r.absence?.status === "APPROVED" &&
                  !r.absence.needsReconfirm && (
                    <p className="text-xs text-sky-700 dark:text-sky-300">
                      {t("m03AttendanceApprovedAbsence")}
                    </p>
                  )}
                {r.absence?.status === "PENDING" && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t("m03AttendancePendingAbsence")}
                  </p>
                )}
                {!enabled && (
                  <div className="space-y-2">
                    <p className="text-sm">
                      {t(
                        r.ineligibleReason === "PAUSED_AT_START"
                          ? "m03AttendancePaused"
                          : r.ineligibleReason === "JOINED_AFTER_START"
                            ? "m03AttendanceJoinedAfter"
                            : "m03AttendanceLeftBefore",
                      )}
                    </p>
                    {r.ineligibleReason === "JOINED_AFTER_START" && (
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={!!e?.exceptionReason}
                          onChange={(event) =>
                            update(r.membershipId, {
                              exceptionReason: event.target.checked
                                ? " "
                                : null,
                            })
                          }
                        />
                        {t("m03AttendanceException")}
                      </label>
                    )}
                    {e?.exceptionReason && (
                      <Input
                        aria-label={t("m03AttendanceExceptionReason")}
                        placeholder={t("m03AttendanceExceptionReason")}
                        value={e.exceptionReason}
                        onChange={(event) =>
                          update(r.membershipId, {
                            exceptionReason: event.target.value,
                          })
                        }
                      />
                    )}
                  </div>
                )}
                {enabled && e && (
                  <>
                    <div
                      role="group"
                      aria-label={`${r.studentName} · ${t("m03AttendanceTitle")}`}
                      className="grid grid-cols-2 gap-2 lg:grid-cols-4"
                    >
                      {MARKS.map((s) => (
                        <StatusChoice
                          key={s}
                          status={s}
                          chosen={e.status === s}
                          onClick={() =>
                            update(r.membershipId, {
                              status: s,
                              lateMinutes: s === "LATE" ? e.lateMinutes : null,
                            })
                          }
                        />
                      ))}
                    </div>
                    {e.status === "LATE" && (
                      <div className="flex flex-wrap gap-3">
                        <label className="text-sm">
                          {t("m03AttendanceLateMinutes")}
                          <Input
                            type="number"
                            min={0}
                            max={720}
                            className="mt-1 w-28"
                            value={e.lateMinutes ?? ""}
                            onChange={(event) =>
                              update(r.membershipId, {
                                lateMinutes: event.target.value
                                  ? Number(event.target.value)
                                  : null,
                              })
                            }
                          />
                        </label>
                        <label className="text-sm">
                          {t("m03AttendanceEarlyMinutes")}
                          <Input
                            type="number"
                            min={0}
                            max={720}
                            className="mt-1 w-28"
                            value={e.earlyLeaveMinutes ?? ""}
                            onChange={(event) =>
                              update(r.membershipId, {
                                earlyLeaveMinutes: event.target.value
                                  ? Number(event.target.value)
                                  : null,
                              })
                            }
                          />
                        </label>
                      </div>
                    )}
                    <details>
                      <summary className="cursor-pointer text-sm text-muted-foreground">
                        {t("m03AttendanceNote")}
                      </summary>
                      <Textarea
                        className="mt-2"
                        value={e.studentNote ?? ""}
                        onChange={(event) =>
                          update(r.membershipId, {
                            studentNote: event.target.value,
                          })
                        }
                      />
                    </details>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </DataPanel>
      {data.lesson.attendanceVersion > 0 && (
        <label className="block text-sm">
          {t("m03AttendanceCorrectionReason")}
          <Textarea
            className="mt-1"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
      )}
      {message && <p role="status">{message}</p>}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 shadow-lg backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-muted-foreground">{summary}</p>
            {draftTime && (
              <p className="text-xs text-muted-foreground">
                {t("m03AttendanceDraftSaved", {
                  time: format.dateTime(new Date(draftTime), {
                    timeStyle: "short",
                  }),
                })}
              </p>
            )}
          </div>
          <Button
            disabled={saving || !eligible.length || !!stale}
            onClick={() => (isOld ? setHistoricalOpen(true) : void save())}
          >
            {t("m03AttendanceSave")}
          </Button>
        </div>
      </div>
      {leaveOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="font-semibold">{t("m03AttendanceUnsaved")}</h2>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setLeaveOpen(false)}>
                {t("m03AttendanceContinue")}
              </Button>
              <Button variant="outline" onClick={() => void leaveWithDraft()}>
                {t("m03AttendanceSaveDraft")}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setBase(JSON.stringify(entries));
                  setLeaveOpen(false);
                  window.location.href = "/giaovien/lich-day";
                }}
              >
                {t("m03AttendanceLeave")}
              </Button>
            </div>
          </div>
        </div>
      )}
      {historicalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="text-lg font-semibold">
              {t("m03AttendanceHistoricalAction")}
            </h2>
            <p className="text-sm">{t("m03AttendanceHistorical")}</p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setHistoricalOpen(false)}
              >
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={!reason.trim()}
                onClick={() => {
                  setHistoricalOpen(false);
                  void save(true);
                }}
              >
                {t("m03AttendanceHistoricalAction")}
              </Button>
            </div>
          </div>
        </div>
      )}
      {voidId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl bg-card p-5">
            <h2 className="font-semibold">{t("m03AttendanceVoid")}</h2>
            <p className="text-sm">{t("m03AttendanceVoidHint")}</p>
            <Textarea
              aria-label={t("m03AttendanceVoidReason")}
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
            />
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setVoidId(null)}>
                {t("m03AttendanceClose")}
              </Button>
              <Button
                disabled={!voidReason.trim()}
                onClick={() => void voidResult()}
              >
                {t("m03AttendanceVoid")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
