"use client";

import { useLocale, useTranslations } from "next-intl";
import { Clock3 } from "lucide-react";
import type { SubmissionLabel } from "@qllh/domain/client";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { deadlineLabel } from "./submission-view";

export function AssignmentStatus({ label }: { label: SubmissionLabel }) {
  const t = useTranslations();
  const tone = {
    RESUBMIT: "PENDING",
    OVERDUE: "REJECTED",
    RETURNED: "READY",
    SUBMITTED: "SENT",
    SUBMITTED_LATE: "OPEN",
    NOT_ASSIGNED: "CLOSED",
    NOT_SUBMITTED: "CLOSED",
  }[label];
  return <StatusBadge status={tone} label={t(`m05SubmissionState_${label}`)} />;
}

export function AssignmentDue({
  dueAt,
  now,
  timeZone,
  absolute = false,
}: {
  dueAt: string | null;
  now: Date;
  timeZone: string;
  absolute?: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const deadline = deadlineLabel(dueAt, now);
  if (deadline.kind === "none" || !dueAt) return <span>{t("m05NoDue")}</span>;
  const date = new Date(dueAt);
  const time = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
  const relative =
    deadline.kind === "relative"
      ? new Intl.NumberFormat(locale, {
          style: "unit",
          unit: deadline.unit,
          unitDisplay: "long",
        }).format(deadline.quantity)
      : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <Clock3 className="size-4 shrink-0" aria-hidden />
      <time dateTime={dueAt} title={time}>
        {relative && !absolute
          ? t("m05SubmissionsLeft", { time: relative })
          : t("m05SubmissionsDue", { time })}
      </time>
      {relative && absolute ? (
        <span>· {t("m05SubmissionsLeft", { time: relative })}</span>
      ) : null}
    </span>
  );
}
