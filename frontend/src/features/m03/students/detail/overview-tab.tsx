"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  ArrowRight,
  Check,
  CirclePause,
  Inbox,
  PartyPopper,
  Pencil,
  Play,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { QueryLink } from "@/features/portals/shared/query-link";
import { Card } from "@/features/m02/classrooms/class-detail/overview-tab";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import { MARK_STYLE, MARKS } from "../../attendance/status";
import { kindLabel } from "../requests-table";
import { AttendanceMeter, percentText } from "../student-parts";
import {
  isCurrent,
  tabHref,
  type Member,
  type MemberAction,
  type PendingRequest,
  type Student,
} from "./types";

type Task = {
  key: string;
  icon: typeof Inbox;
  tone: "warning" | "primary";
  title: string;
  detail?: string;
  actions: React.ReactNode;
};

/**
 * Tổng quan: "việc cần làm" thông minh (yêu cầu chờ duyệt, chuyên cần dưới
 * ngưỡng, lớp đang tạm nghỉ), rồi ba thẻ tóm tắt — mỗi thẻ dẫn tới tab chi
 * tiết. Không đổ mọi số liệu ra cùng lúc.
 */
export function OverviewTab({
  student,
  onReview,
  onAction,
}: {
  student: Student;
  onReview: (request: PendingRequest, decision: "approve" | "reject") => void;
  onAction: (member: Member, kind: MemberAction) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const byId = new Map(student.memberships.map((m) => [m.id, m]));
  const current = student.memberships.filter(isCurrent);
  const day = (value: string, timeZone = "UTC") =>
    format.dateTime(new Date(value), { dateStyle: "medium", timeZone });

  const tasks: Task[] = [];
  for (const request of student.requests) {
    const member = byId.get(request.membershipId);
    tasks.push({
      key: `request-${request.id}`,
      icon: Inbox,
      tone: "warning",
      title: t("m03StudentsTaskRequest", {
        kind: t(kindLabel[request.kind]),
        className: member?.className ?? "",
      }),
      detail: [
        request.requestedStart
          ? t("m03StudentsFromDate", { date: day(request.requestedStart) })
          : null,
        request.expectedReturn
          ? t("m03StudentsReturnDate", { date: day(request.expectedReturn) })
          : null,
        request.reason ? `“${request.reason}”` : null,
      ]
        .filter(Boolean)
        .join(" · "),
      actions: (
        <>
          <Button size="sm" onClick={() => onReview(request, "approve")}>
            <Check aria-hidden />
            {t("m03StudentsApprove")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onReview(request, "reject")}
          >
            <X aria-hidden />
            {t("m03StudentsReject")}
          </Button>
        </>
      ),
    });
  }
  for (const member of current) {
    if (member.attendance?.warning && member.attendance.rate !== null)
      tasks.push({
        key: `warn-${member.id}`,
        icon: TriangleAlert,
        tone: "warning",
        title: t("m03StudentsTaskAttendance", {
          className: member.className,
          rate: percentText(locale, member.attendance.rate),
        }),
        detail: t("m03StudentsTaskAttendanceHint"),
        actions: (
          <QueryLink
            href={tabHref("diem-danh")}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {t("m03StudentsViewAttendance")}
            <ArrowRight aria-hidden />
          </QueryLink>
        ),
      });
    const waiting = student.requests.some((r) => r.membershipId === member.id);
    if (member.status === "PAUSED" && !waiting)
      tasks.push({
        key: `paused-${member.id}`,
        icon: CirclePause,
        tone: "primary",
        title: t("m03StudentsTaskPaused", { className: member.className }),
        detail: [
          member.keepSeat
            ? t("m03StudentsSeatKept")
            : t("m03StudentsSeatReleased"),
          member.expectedReturnAt
            ? t("m03StudentsReturnDate", {
                date: day(member.expectedReturnAt, member.timezone),
              })
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
        actions: (
          <Button
            size="sm"
            variant="outline"
            onClick={() => onAction(member, "return")}
          >
            <Play aria-hidden />
            {t("m03StudentsReturn")}
          </Button>
        ),
      });
  }

  const generalNote = student.notes.find((n) => n.classId === null);

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card
        title={t("m03StudentsNeedsAttention")}
        className="lg:col-span-2"
        aside={
          tasks.length ? (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 tabular-nums dark:text-amber-300">
              {tasks.length}
            </span>
          ) : null
        }
      >
        {tasks.length ? (
          <ul className="grid gap-2">
            {tasks.map(({ key, icon: Icon, tone, title, detail, actions }) => (
              <li
                key={key}
                className="flex flex-wrap items-center gap-3 rounded-xl border bg-background/60 p-3"
              >
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-lg",
                    tone === "warning"
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : "bg-primary/10 text-primary",
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{title}</p>
                  {detail ? (
                    <p className="text-xs break-words text-muted-foreground">
                      {detail}
                    </p>
                  ) : null}
                </div>
                <div className="flex w-full flex-wrap gap-2 pl-12 sm:w-auto sm:shrink-0 sm:pl-0">
                  {actions}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <PartyPopper aria-hidden className="size-4 text-primary" />
            {t("m03StudentsAllGood")}
          </p>
        )}
      </Card>

      <Card
        title={t("m03AttendanceRateShort")}
        aside={
          <QueryLink
            href={tabHref("diem-danh")}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {t("m03StudentsDetails")}
            <ArrowRight aria-hidden />
          </QueryLink>
        }
      >
        <AttendanceCard student={student} />
      </Card>

      <Card
        title={t("m03StudentsCurrentClasses")}
        className="lg:col-span-2"
        aside={
          <QueryLink
            href={tabHref("lop-hoc")}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            {t("m03StudentsDetails")}
            <ArrowRight aria-hidden />
          </QueryLink>
        }
      >
        {current.length ? (
          <ul className="divide-y">
            {current.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <a
                    href={`/giaovien/lop-hoc/${member.classId}`}
                    className="font-medium break-words hover:text-primary hover:underline"
                  >
                    {member.className}
                  </a>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{member.classCode}</span>
                    {" · "}
                    {t("m03StudentsJoinedOn", {
                      date: day(member.joinedAt, member.timezone),
                    })}
                  </p>
                </div>
                {member.status !== "ACTIVE" ? (
                  <AdmissionBadge kind="Membership" status={member.status} />
                ) : null}
                <AttendanceMeter
                  summary={member.attendance}
                  locale={locale}
                  compact
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("m03StudentsNoCurrentClass")}
            {student.memberships.length ? (
              <>
                {" "}
                <QueryLink
                  href={tabHref("lop-da-hoc")}
                  className="font-medium text-primary hover:underline"
                >
                  {t("m03StudentsSeePastClasses")}
                </QueryLink>
              </>
            ) : null}
          </p>
        )}
      </Card>

      <Card
        title={t("m03StudentsGeneralNote")}
        aside={
          <QueryLink
            href={tabHref("ghi-chu")}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <Pencil aria-hidden />
            {generalNote ? t("m03StudentsEdit") : t("m03StudentsWriteNote")}
          </QueryLink>
        }
      >
        <p
          className={cn(
            "line-clamp-5 text-sm whitespace-pre-line",
            generalNote ? "text-foreground/90" : "text-muted-foreground italic",
          )}
        >
          {generalNote?.body ?? t("m03StudentsNoNoteYet")}
        </p>
      </Card>
    </div>
  );
}

/** Tỷ lệ lớn + thanh tiến độ + bốn trạng thái (màu theo quy ước điểm danh). */
export function AttendanceCard({ student }: { student: Student }) {
  const t = useTranslations();
  const locale = useLocale();
  const summary = student.attendance;
  if (!summary || summary.rate === null)
    return (
      <p className="text-sm text-muted-foreground">
        {t("m03StudentsNoAttendanceHint")}
      </p>
    );
  return (
    <div className="grid gap-4">
      <div>
        <p className="flex items-baseline justify-between gap-2">
          <span
            className={cn(
              "text-3xl font-semibold tabular-nums",
              summary.warning && "text-amber-700 dark:text-amber-300",
            )}
          >
            {percentText(locale, summary.rate)}
          </span>
          <span className="text-sm text-muted-foreground">
            {t("m03StudentsLessonsCount", { count: summary.recorded })}
          </span>
        </p>
        <div
          role="progressbar"
          aria-label={t("m03AttendanceRateShort")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(summary.rate)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full",
              summary.warning ? "bg-amber-500" : "bg-primary",
            )}
            style={{ width: `${Math.min(100, summary.rate)}%` }}
          />
        </div>
        {summary.warning ? (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300">
            <TriangleAlert aria-hidden className="size-3.5" />
            {t("m03StudentsAttendanceWarning")}
          </p>
        ) : null}
      </div>
      <ul className="grid grid-cols-2 gap-2 text-sm">
        {MARKS.map((mark) => {
          const style = MARK_STYLE[mark];
          const Icon = style.icon;
          return (
            <li
              key={mark}
              className="flex items-center gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5"
            >
              <Icon aria-hidden className={cn("size-4", style.text)} />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {t(style.short)}
              </span>
              <span className="font-medium tabular-nums">
                {summary.counts[mark]}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
