"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Check, CalendarDays, X } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { toast } from "@qllh/ui/components/sonner";
import { BlobAvatar } from "@/components/blob-avatar";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useApiQuery } from "@/lib/api-query";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { MascotLoader, MascotNotice } from "@/features/mascot";
import { MinuteField, StatusBadge, StatusSegment, type Mark } from "./status";
type Absence = {
  id: string;
  code: string;
  status: string;
  version: number;
  reason: string | null;
  needsReconfirm: boolean;
  lesson: {
    id: string;
    code: string;
    startsAt: string;
    classroom: { name: string };
  };
  membership: { student: { code: string; user: { name: string } | null } };
};
type Dispute = {
  id: string;
  status: string;
  body: string;
  createdAt: string;
  attendance: {
    status: Mark;
    lateMinutes: number | null;
    roster: {
      membership: { student: { code: string; user: { name: string } | null } };
      lesson: { code: string; startsAt: string; timezone: string };
    };
  };
};
function Person({
  name,
  children,
}: {
  name: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <BlobAvatar seed={name} className="size-9" />
      <div className="min-w-0 space-y-1">
        <p className="truncate text-sm font-medium">{name}</p>
        {children}
      </div>
    </div>
  );
}
function Quote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-lg border-l-2 border-primary/40 bg-muted/50 px-3 py-1.5 text-sm">
      {children}
    </p>
  );
}

/** Danh sách báo vắng cần xử lý: duyệt một chạm, từ chối mở hộp nhập lý do. */
export function AbsenceReviewList({
  classId,
  lessonId,
  onChanged,
}: {
  classId?: string;
  lessonId?: string;
  onChanged?: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [selected, setSelected] = useState<Absence | null>(null);
  const [decision, setDecision] = useState<"APPROVED" | "REJECTED">("APPROVED");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  // Cache: quay lại danh sách báo vắng hiện ngay rồi làm mới ngầm.
  const query = useApiQuery<Absence[]>(
    `/api/m03/absences${classId ? `?classId=${encodeURIComponent(classId)}` : ""}`,
  );
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["absences"], () => query.refetch());
  const rows =
    query.data?.filter((row) => !lessonId || row.lesson.id === lessonId) ??
    null;
  const error = !rows && query.error ? errorText(query.error.code) : null;
  const load = () => query.refetch();
  async function review(
    row: Absence,
    choice: "APPROVED" | "REJECTED",
    text = "",
  ) {
    setBusy(row.id);
    const r = await apiRequest(`/api/m03/absences/${row.id}/review`, {
      body: {
        expectedVersion: row.version,
        decision: choice,
        rejectReason: choice === "REJECTED" ? text : undefined,
        reason: row.status !== "PENDING" ? text : undefined,
      },
    });
    setBusy(null);
    if (!r.ok) {
      toast.error(errorText(r.code));
      return;
    }
    setSelected(null);
    setReason("");
    toast.success(t("m03AttendanceSaved"));
    await load();
    onChanged?.();
  }
  function open(row: Absence, choice: "APPROVED" | "REJECTED") {
    // Báo vắng đang chờ: duyệt ngay; từ chối hoặc xử lý lại cần lý do.
    if (choice === "APPROVED" && row.status === "PENDING") {
      void review(row, "APPROVED");
      return;
    }
    setSelected(row);
    setDecision(choice);
    setReason("");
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
  // Chờ duyệt, cộng báo vắng đã xử lý nhưng buổi vừa đổi giờ — chỉ khi buổi
  // chưa bắt đầu (sau đó không đổi quyết định được nữa, thiết kế M03 8.6).
  const pending = rows.filter(
    (r) =>
      r.status === "PENDING" ||
      (r.needsReconfirm && new Date(r.lesson.startsAt).getTime() > now),
  );
  const needReason =
    !!selected && (decision === "REJECTED" || selected.status !== "PENDING");
  return (
    <>
      {pending.length ? (
        <ul className="divide-y">
          {pending.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
            >
              <Person
                name={
                  r.membership.student.user?.name ?? r.membership.student.code
                }
              >
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/80">
                    {r.lesson.classroom.name}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays aria-hidden className="size-3.5" />
                    {r.lesson.code} ·{" "}
                    {format.dateTime(new Date(r.lesson.startsAt), {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </p>
                {r.reason && <Quote>{r.reason}</Quote>}
                {r.needsReconfirm && (
                  <p className="text-xs text-amber-700 dark:text-amber-300">
                    {t(
                      r.status === "APPROVED"
                        ? "m03AttendanceReconfirmApproved"
                        : "m03AttendanceReconfirmTeacher",
                    )}
                  </p>
                )}
              </Person>
              <div className="flex shrink-0 gap-2 sm:pt-0.5">
                {r.status !== "REJECTED" && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => open(r, "REJECTED")}
                  >
                    <X aria-hidden />
                    {t("m03AttendanceReject")}
                  </Button>
                )}
                {r.status !== "APPROVED" && (
                  <Button
                    size="sm"
                    disabled={busy === r.id}
                    onClick={() => open(r, "APPROVED")}
                  >
                    <Check aria-hidden />
                    {t("m03AttendanceApprove")}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState mascot="empty" title={t("m03AttendanceNoAbsences")} />
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(value) => {
          if (!value) setSelected(null);
        }}
      >
        {selected && (
          <DialogContent
            closeLabel={t("m03AttendanceClose")}
            className="gap-4 p-5 sm:max-w-md"
          >
            <DialogHeader>
              <DialogTitle>
                {t(
                  decision === "APPROVED"
                    ? "m03AttendanceApproveAbsence"
                    : "m03AttendanceRejectAbsence",
                )}
              </DialogTitle>
              <DialogDescription>
                {selected.membership.student.user?.name ??
                  selected.membership.student.code}{" "}
                · {selected.lesson.classroom.name} · {selected.lesson.code}
              </DialogDescription>
            </DialogHeader>
            {selected.reason && <Quote>{selected.reason}</Quote>}
            {decision === "REJECTED" && (
              <p className="text-sm text-muted-foreground">
                {t("m03AttendanceRejectHint")}
              </p>
            )}
            {needReason && (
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
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
            <DialogFooter className="-mx-5 -mb-5 px-5">
              <DialogClose render={<Button variant="outline" />}>
                {t("m03AttendanceClose")}
              </DialogClose>
              <Button
                variant={decision === "REJECTED" ? "destructive" : "default"}
                disabled={
                  busy === selected.id || (needReason && !reason.trim())
                }
                onClick={() => void review(selected, decision, reason)}
              >
                {t(
                  decision === "APPROVED"
                    ? "m03AttendanceApproveAbsence"
                    : "m03AttendanceRejectAbsence",
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/**
 * Đối soát điểm danh đang mở của học viên. Trả lời "Giữ nguyên" hoặc sửa kết
 * quả ngay trong hộp này: server sửa điểm danh (lý do = câu trả lời) và đóng
 * đối soát trong cùng một transaction (thiết kế M03 mục 8.9).
 */
export function DisputeReviewList({ onChanged }: { onChanged?: () => void }) {
  const t = useTranslations();
  const format = useFormatter();
  const errorText = useErrorText();
  const [selected, setSelected] = useState<Dispute | null>(null);
  const [response, setResponse] = useState("");
  const [mark, setMark] = useState<Mark>("PRESENT");
  const [lateMinutes, setLateMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // Cache: quay lại danh sách khiếu nại hiện ngay rồi làm mới ngầm.
  const query = useApiQuery<Dispute[]>("/api/m03/disputes");
  // Realtime (ADR 0012): tự tải lại khi có thông báo liên quan.
  useLiveRefresh(["absences", "attendance"], () => query.refetch());
  const rows = query.data ?? null;
  const error = !rows && query.error ? errorText(query.error.code) : null;
  const load = () => query.refetch();
  function pick(dispute: Dispute) {
    setSelected(dispute);
    setResponse("");
    setMark(dispute.attendance.status);
    setLateMinutes(dispute.attendance.lateMinutes);
  }
  const corrected =
    selected !== null &&
    (mark !== selected.attendance.status ||
      (mark === "LATE" && lateMinutes !== selected.attendance.lateMinutes));
  async function resolve(changed: boolean) {
    if (!selected) return;
    setBusy(true);
    const r = await apiRequest(`/api/m03/disputes/${selected.id}/resolve`, {
      body: changed
        ? {
            changed,
            response,
            correction: {
              status: mark,
              lateMinutes: mark === "LATE" ? lateMinutes : null,
            },
          }
        : { changed, response },
    });
    setBusy(false);
    if (!r.ok) {
      toast.error(errorText(r.code));
      if (r.code === "DISPUTE_NOT_OPEN") {
        setSelected(null);
        await load();
      }
      return;
    }
    setSelected(null);
    setResponse("");
    toast.success(t("m03AttendanceSaved"));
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
  const open = rows.filter((d) => d.status === "OPEN");
  const lessonLabel = (d: Dispute) => {
    const lesson = d.attendance.roster.lesson;
    return `${lesson.code} · ${format.dateTime(new Date(lesson.startsAt), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: lesson.timezone,
    })}`;
  };
  return (
    <>
      {open.length ? (
        <ul className="divide-y">
          {open.map((d) => {
            const student = d.attendance.roster.membership.student;
            return (
              <li
                key={d.id}
                className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <Person name={student.user?.name ?? student.code}>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarDays aria-hidden className="size-3.5" />
                    {lessonLabel(d)}
                  </span>
                  <StatusBadge status={d.attendance.status} />
                  <Quote>{d.body}</Quote>
                </Person>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => pick(d)}
                >
                  {t("m03AttendanceResolve")}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState mascot="empty" title={t("m03AttendanceNoDisputes")} />
      )}
      <Dialog
        open={!!selected}
        onOpenChange={(value) => {
          if (!value) setSelected(null);
        }}
      >
        {selected && (
          <DialogContent
            closeLabel={t("m03AttendanceClose")}
            className="max-h-[90dvh] gap-4 overflow-y-auto p-5 sm:max-w-md"
          >
            <DialogHeader>
              <DialogTitle>{t("m03AttendanceResolve")}</DialogTitle>
              <DialogDescription>
                {(selected.attendance.roster.membership.student.user?.name ??
                  selected.attendance.roster.membership.student.code) +
                  " · " +
                  lessonLabel(selected)}
              </DialogDescription>
            </DialogHeader>
            <Quote>{selected.body}</Quote>
            <div className="grid gap-2">
              <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                {t("m03AttendanceResolveCurrent")}
                <StatusBadge status={selected.attendance.status} />
              </p>
              <p className="text-sm font-medium">
                {t("m03AttendanceResolveNew")}
              </p>
              <StatusSegment
                label={t("m03AttendanceResolveNew")}
                value={mark}
                onChange={(next) => {
                  setMark(next);
                  if (next !== "LATE") setLateMinutes(null);
                }}
              />
              {mark === "LATE" ? (
                <MinuteField
                  label={t("m03AttendanceLateMinutes")}
                  unit={t("m03AttendanceMinutes")}
                  value={lateMinutes}
                  onChange={setLateMinutes}
                />
              ) : null}
            </div>
            <div className="grid gap-1.5">
              <label
                htmlFor={`dispute-response-${selected.id}`}
                className="text-sm font-medium"
              >
                {t("m03AttendanceResolveResponse")}
              </label>
              <Textarea
                id={`dispute-response-${selected.id}`}
                aria-describedby={`dispute-hint-${selected.id}`}
                rows={3}
                maxLength={1000}
                value={response}
                onChange={(event) => setResponse(event.target.value)}
              />
              <p
                id={`dispute-hint-${selected.id}`}
                className="text-xs text-muted-foreground"
              >
                {t("m03AttendanceResolveHint")}
              </p>
            </div>
            <DialogFooter className="-mx-5 -mb-5 px-5">
              <DialogClose render={<Button variant="outline" />}>
                {t("m03AttendanceClose")}
              </DialogClose>
              {corrected ? (
                <Button
                  disabled={!response.trim() || busy}
                  onClick={() => void resolve(true)}
                >
                  {t("m03AttendanceResolveCorrectSubmit")}
                </Button>
              ) : (
                <Button
                  disabled={!response.trim() || busy}
                  onClick={() => void resolve(false)}
                >
                  {t("m03AttendanceResolveUnchanged")}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}

/** Khối duyệt báo vắng (và đối soát khi xem toàn workspace) — dùng ở tab lớp. */
export function AbsenceReviewPanel({
  classId,
  lessonId,
  onChanged,
}: {
  classId?: string;
  lessonId?: string;
  onChanged?: () => void;
}) {
  const t = useTranslations();
  return (
    <div className={lessonId ? "[&_button]:min-h-11" : "space-y-4"}>
      <DataPanel
        title={lessonId ? undefined : t("m03AttendanceAbsencesPending")}
      >
        <AbsenceReviewList
          classId={classId}
          lessonId={lessonId}
          onChanged={onChanged}
        />
      </DataPanel>
      {!classId && (
        <DataPanel title={t("m03AttendanceDisputesOpen")}>
          <DisputeReviewList onChanged={onChanged} />
        </DataPanel>
      )}
    </div>
  );
}
