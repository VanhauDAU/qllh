"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { PageHeader } from "@/features/portals/shared/page-header";
import { SectionTabs, pickTab } from "@/features/portals/shared/section-tabs";
import { studentStatusLabel } from "./status-label";

type Member = {
  id: string;
  classId: string;
  className: string;
  timezone: string;
  status: string;
  keepSeat: boolean;
  joinedAt: string;
  endedAt: string | null;
  version: number;
  fee: { originalFee: string; currency: string } | null;
  changes: {
    id: string;
    fromStatus: string | null;
    toStatus: string;
    effectiveAt: string;
    reason: string | null;
    voidedAt: string | null;
  }[];
};
type Student = {
  id: string;
  code: string;
  name: string;
  chineseName: string | null;
  email: string | null;
  joinedAt: string;
  memberships: Member[];
  tags: { label: string }[];
  notes: {
    id: string;
    classId: string | null;
    body: string;
    version: number;
  }[];
};
const tabKeys = [
  ["overview", "m03StudentsOverview"],
  ["classes", "m03StudentsClasses"],
  ["history", "m03StudentsHistory"],
  ["attendance", "m03StudentsAttendance"],
  ["assignments", "m03StudentsAssignments"],
  ["tuition", "m03StudentsTuition"],
  ["notes", "m03StudentsNotes"],
  ["changes", "m03StudentsChanges"],
] as const;

export function StudentDetailScreen({
  studentId,
  tab,
}: {
  studentId: string;
  tab?: string;
}) {
  const t = useTranslations();
  const errorText = useErrorText();
  const [student, setStudent] = useState<Student | null>(null);
  const [message, setMessage] = useState("");
  const [action, setAction] = useState<{
    member: Member;
    kind: "pause" | "return" | "withdraw";
  } | null>(null);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [keepSeat, setKeepSeat] = useState(true);
  const [note, setNote] = useState("");
  const [noteClass, setNoteClass] = useState("");
  const [correction, setCorrection] = useState<{
    member: Member;
    changeId: string;
  } | null>(null);
  const [correctStatus, setCorrectStatus] = useState<
    "ACTIVE" | "PAUSED" | "WITHDRAWN" | "COMPLETED" | "TRANSFERRED"
  >("ACTIVE");
  const [impact, setImpact] = useState<{
    affectedLessons: number;
    excludedResults: number;
    addedEligibility: number;
    occupiedDelta: number;
    personsDelta: number;
  } | null>(null);
  async function load() {
    const r = await apiRequest<Student>(`/api/m03/students/${studentId}`);
    if (r.ok) {
      setStudent(r.data);
      setNote(r.data.notes.find((x) => x.classId === null)?.body ?? "");
    } else setMessage(errorText(r.code));
  }
  useEffect(() => {
    void apiRequest<Student>(`/api/m03/students/${studentId}`).then((r) => {
      if (r.ok) {
        setStudent(r.data);
        setNote(r.data.notes.find((x) => x.classId === null)?.body ?? "");
      } else setMessage(t("error"));
    });
  }, [studentId, t]);
  const tabs = tabKeys.map(([id, key]) => ({
    id,
    label: t(key),
    ...(["attendance", "assignments"].includes(id)
      ? { badge: t("m03StudentsComing") }
      : {}),
  }));
  const active = pickTab(tabs, tab);
  async function submitAction() {
    if (!action) return;
    const body =
      action.kind === "return"
        ? { expectedVersion: action.member.version, reason }
        : {
            expectedVersion: action.member.version,
            effectiveDate: date,
            reason,
            ...(action.kind === "pause" ? { keepSeat } : { confirmed: true }),
          };
    const r = await apiRequest(
      `/api/m03/memberships/${action.member.id}/${action.kind}`,
      { body },
    );
    setMessage(r.ok ? t("m03StudentsSaved") : errorText(r.code));
    if (r.ok) {
      setAction(null);
      void load();
    }
  }
  async function correctHistory(apply: boolean) {
    if (!correction) return;
    const input = {
      changeId: correction.changeId,
      toStatus: correctStatus,
      effectiveDate: date,
      keepSeat,
      ...(apply ? { expectedVersion: correction.member.version, reason } : {}),
    };
    const r = await apiRequest<typeof impact>(
      `/api/m03/memberships/${correction.member.id}/history/${apply ? "apply" : "preview"}`,
      { body: input },
    );
    if (r.ok) {
      setImpact(r.data);
      if (apply) {
        setCorrection(null);
        setMessage(t("m03StudentsSaved"));
        void load();
      }
    } else setMessage(errorText(r.code));
  }
  async function saveNote() {
    const prior = student?.notes.find((x) => x.classId === (noteClass || null));
    const url = noteClass
      ? `/api/m03/students/${studentId}/classes/${noteClass}/note`
      : `/api/m03/students/${studentId}/note`;
    const r = await apiRequest(url, {
      method: "PUT",
      body: { body: note, expectedVersion: prior?.version ?? 0 },
    });
    setMessage(r.ok ? t("m03StudentsSaved") : errorText(r.code));
    if (r.ok) void load();
  }
  return (
    <div className="space-y-5">
      <Link href="/giaovien/hoc-vien" className="text-sm underline">
        {t("m03StudentsBack")}
      </Link>
      <PageHeader
        title={student?.name ?? t("m03StudentsTitle")}
        description={
          student
            ? `${student.code} · ${student.chineseName ?? ""} · ${student.email ?? ""}`
            : ""
        }
      />
      <SectionTabs
        tabs={tabs}
        active={active}
        label={t("m03StudentsTitle")}
        variant="pills"
      />
      {message && <p role="status">{message}</p>}
      {student && (
        <>
          {active === "overview" && (
            <div className="space-y-3 rounded-xl border bg-card p-4">
              <p>
                {t("m03StudentsJoined")}: {student.joinedAt.slice(0, 10)}
              </p>
              <p>
                {t("m03StudentsTags")}:{" "}
                {student.tags.map((x) => x.label).join(", ") ||
                  t("m03StudentsNoData")}
              </p>
              <p>
                {t("m03StudentsClasses")}:{" "}
                {
                  student.memberships.filter((m) =>
                    ["ACTIVE", "PAUSED"].includes(m.status),
                  ).length
                }
              </p>
            </div>
          )}
          {active === "classes" && (
            <div className="space-y-3">
              {student.memberships
                .filter((m) => ["ACTIVE", "PAUSED"].includes(m.status))
                .map((m) => (
                  <article
                    key={m.id}
                    className="space-y-2 rounded-xl border bg-card p-4"
                  >
                    <h2 className="font-semibold">
                      {m.className} · {studentStatusLabel(t, m.status)}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {m.timezone} ·{" "}
                      {m.keepSeat ? t("m03StudentsKeepSeat") : ""}
                    </p>
                    <div className="flex gap-2">
                      {m.status === "ACTIVE" && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setAction({ member: m, kind: "pause" })
                          }
                        >
                          {t("m03StudentsPause")}
                        </Button>
                      )}
                      {m.status === "PAUSED" && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setAction({ member: m, kind: "return" })
                          }
                        >
                          {t("m03StudentsReturn")}
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        onClick={() =>
                          setAction({ member: m, kind: "withdraw" })
                        }
                      >
                        {t("m03StudentsWithdraw")}
                      </Button>
                    </div>
                  </article>
                ))}
            </div>
          )}
          {active === "history" && (
            <div className="space-y-2">
              {student.memberships.map((m) => (
                <article key={m.id} className="rounded-xl border p-4">
                  {m.className} · {studentStatusLabel(t, m.status)} ·{" "}
                  {m.joinedAt.slice(0, 10)}
                  {m.endedAt ? ` – ${m.endedAt.slice(0, 10)}` : ""}
                </article>
              ))}
            </div>
          )}
          {(active === "attendance" || active === "assignments") && (
            <div className="rounded-xl border bg-card p-6">
              {t("m03StudentsComing")}
            </div>
          )}
          {active === "tuition" && (
            <div className="space-y-2">
              {student.memberships.map((m) => (
                <article key={m.id} className="rounded-xl border p-4">
                  {m.className}: {t("m03StudentsFeeSnapshot")}{" "}
                  {m.fee
                    ? `${m.fee.originalFee} ${m.fee.currency}`
                    : t("m03StudentsNoData")}{" "}
                  · {t("m03StudentsNoLedger")}
                </article>
              ))}
            </div>
          )}
          {active === "notes" && (
            <div className="space-y-3 rounded-xl border p-4">
              <label className="block text-sm">
                {t("m03StudentsClasses")}
                <select
                  className="ml-2 rounded border bg-background p-2"
                  value={noteClass}
                  onChange={(e) => {
                    setNoteClass(e.target.value);
                    setNote(
                      student.notes.find(
                        (n) => n.classId === (e.target.value || null),
                      )?.body ?? "",
                    );
                  }}
                >
                  <option value="">{t("m03StudentsOverview")}</option>
                  {student.memberships.map((m) => (
                    <option key={m.id} value={m.classId}>
                      {m.className}
                    </option>
                  ))}
                </select>
              </label>
              <textarea
                className="min-h-28 w-full rounded border bg-background p-2"
                aria-label={t("m03StudentsNoteBody")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button onClick={() => void saveNote()}>
                {t("m03StudentsSave")}
              </Button>
            </div>
          )}
          {active === "changes" && (
            <div className="space-y-2">
              {student.memberships.flatMap((m) =>
                m.changes.map((c) => (
                  <article key={c.id} className="rounded-xl border p-4">
                    {m.className}:{" "}
                    {c.fromStatus ? studentStatusLabel(t, c.fromStatus) : "—"} →{" "}
                    {studentStatusLabel(t, c.toStatus)} ·{" "}
                    {c.effectiveAt.slice(0, 10)} {c.voidedAt ? "(void)" : ""}
                    <p className="text-sm text-muted-foreground">{c.reason}</p>
                    {!c.voidedAt && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setCorrection({ member: m, changeId: c.id });
                          setCorrectStatus(c.toStatus as typeof correctStatus);
                          setDate(c.effectiveAt.slice(0, 10));
                          setKeepSeat(m.keepSeat);
                          setImpact(null);
                        }}
                      >
                        {t("m03StudentsCorrect")}
                      </Button>
                    )}
                  </article>
                )),
              )}
            </div>
          )}
        </>
      )}
      {correction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("m03StudentsCorrect")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-xl bg-background p-5 shadow-xl">
            <h2 className="font-semibold">{t("m03StudentsCorrect")}</h2>
            <select
              className="w-full rounded border bg-background p-2"
              aria-label={t("m03StudentsStatus")}
              value={correctStatus}
              onChange={(e) => {
                setCorrectStatus(e.target.value as typeof correctStatus);
                setImpact(null);
              }}
            >
              {[
                "ACTIVE",
                "PAUSED",
                "WITHDRAWN",
                "COMPLETED",
                "TRANSFERRED",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <Input
              type="date"
              aria-label={t("m03StudentsEffectiveDate")}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setImpact(null);
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={keepSeat}
                onChange={(e) => {
                  setKeepSeat(e.target.checked);
                  setImpact(null);
                }}
              />{" "}
              {t("m03StudentsKeepSeat")}
            </label>
            <Input
              aria-label={t("m03StudentsReason")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Button
              disabled={!date}
              variant="outline"
              onClick={() => void correctHistory(false)}
            >
              {t("m03StudentsPreview")}
            </Button>
            {impact && (
              <p role="status" className="text-sm">
                {t("m03StudentsAffectedLessons")}: {impact.affectedLessons};{" "}
                {t("m03StudentsExcludedResults")}: {impact.excludedResults}; Δ{" "}
                {t("m03StudentsMemberships")}: {impact.personsDelta}; Δ{" "}
                {t("m03StudentsClasses")}: {impact.occupiedDelta}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                disabled={!impact || !reason}
                onClick={() => void correctHistory(true)}
              >
                {t("m03StudentsApply")}
              </Button>
              <Button variant="outline" onClick={() => setCorrection(null)}>
                {t("m03StudentsBack")}
              </Button>
            </div>
          </div>
        </div>
      )}
      {action && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("m03StudentsConfirm")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-3 rounded-xl bg-background p-5 shadow-xl">
            <h2 className="font-semibold">
              {t(
                action.kind === "pause"
                  ? "m03StudentsPause"
                  : action.kind === "return"
                    ? "m03StudentsReturn"
                    : "m03StudentsWithdraw",
              )}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t(
                action.kind === "pause"
                  ? "m03StudentsPauseHint"
                  : action.kind === "return"
                    ? "m03StudentsReturnHint"
                    : "m03StudentsWithdrawHint",
              )}
            </p>
            {action.kind !== "return" && (
              <Input
                type="date"
                aria-label={t("m03StudentsEffectiveDate")}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            )}
            <Input
              aria-label={t("m03StudentsReason")}
              placeholder={t("m03StudentsReason")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            {action.kind === "pause" && (
              <label>
                <input
                  type="checkbox"
                  checked={keepSeat}
                  onChange={(e) => setKeepSeat(e.target.checked)}
                />{" "}
                {t("m03StudentsKeepSeat")}
              </label>
            )}
            <div className="flex gap-2">
              <Button
                disabled={!reason || (action.kind !== "return" && !date)}
                onClick={() => void submitAction()}
              >
                {t("m03StudentsConfirm")}
              </Button>
              <Button variant="outline" onClick={() => setAction(null)}>
                {t("m03StudentsBack")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
