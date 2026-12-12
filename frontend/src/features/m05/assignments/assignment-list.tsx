"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarClock, GraduationCap, NotebookPen } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { assignmentEditorHref, assignmentHref } from "../shared/links";
import { KIND_ICON, StageBadge, useAssignmentText } from "./labels";
import type { AssignmentRowView } from "./types";

/** Bài nháp mở thẳng trình soạn; bài đã giao mở trang chi tiết. */
export const rowHref = (row: Pick<AssignmentRowView, "id" | "stage">) =>
  row.stage === "DRAFT" || row.stage === "SCHEDULED"
    ? assignmentEditorHref(row.id)
    : assignmentHref(row.id);

/** Thanh "18/20 đã nộp" kèm số chưa chấm. */
import { scheduleFailure } from "./schedule-feedback";

export function SubmissionProgress({
  counts,
  className,
}: {
  counts: AssignmentRowView["counts"];
  className?: string;
}) {
  const t = useTranslations();
  const ratio = counts.assigned ? counts.submitted / counts.assigned : 0;
  return (
    <div className={cn("grid gap-1", className)}>
      <p className="flex items-baseline justify-between gap-2 text-xs">
        <span className="tabular-nums">
          {t("m05AssignmentsSubmittedOf", {
            submitted: counts.submitted,
            assigned: counts.assigned,
          })}
        </span>
        {counts.ungraded ? (
          <span className="font-medium text-amber-700 tabular-nums dark:text-amber-300">
            {t("m05AssignmentsUngraded", { count: counts.ungraded })}
          </span>
        ) : null}
      </p>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

/** Danh sách bài tập: một bố cục co giãn từ điện thoại tới máy tính. */
export function AssignmentList({
  rows,
  now,
  showClass = true,
}: {
  rows: AssignmentRowView[];
  now: string;
  /** Tab của lớp không cần nhắc lại tên lớp. */
  showClass?: boolean;
}) {
  const t = useTranslations();
  const text = useAssignmentText();
  return (
    <ul className="divide-y">
      {rows.map((row) => {
        const Icon = KIND_ICON[row.kind];
        const failure = row.publishFailureReasons.length
          ? scheduleFailure(row.publishFailureReasons)
          : null;
        const issued = row.stage === "OPEN" || row.stage === "CLOSED";
        const remaining =
          row.stage === "OPEN" ? text.remaining(row.dueAt, now) : null;
        return (
          <li key={row.id}>
            <Link
              href={rowHref(row)}
              className="grid gap-x-4 gap-y-2 p-3 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset sm:px-4 lg:grid-cols-[minmax(0,1fr)_13rem_11rem] lg:items-center"
            >
              <div className="flex min-w-0 items-start gap-3">
                <span
                  title={text.kind(row.kind)}
                  className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"
                >
                  <Icon aria-hidden className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={cn(
                        "min-w-0 font-medium break-words",
                        !row.title && "text-muted-foreground italic",
                      )}
                    >
                      {row.title || t("m05AssignmentsUntitled")}
                    </span>
                    <StageBadge stage={row.stage} />
                    {row.hasPendingRevision ? (
                      <span className="text-xs text-amber-700 dark:text-amber-300">
                        {t("m05AssignmentsPendingRevision")}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">{row.code}</span>
                    <span className="sr-only">{text.kind(row.kind)}</span>
                    {showClass ? (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <GraduationCap
                          aria-hidden
                          className="size-3.5 shrink-0"
                        />
                        <span className="truncate">{row.class.name}</span>
                      </span>
                    ) : null}
                    {row.lesson ? (
                      <span className="inline-flex min-w-0 items-center gap-1">
                        <NotebookPen
                          aria-hidden
                          className="size-3.5 shrink-0"
                        />
                        <span className="truncate">
                          {row.lesson.title
                            ? `${row.lesson.code} · ${row.lesson.title}`
                            : row.lesson.code}
                        </span>
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground max-lg:pl-13">
                <CalendarClock
                  aria-hidden
                  className="mt-0.5 size-3.5 shrink-0"
                />
                <span className="sr-only">{t("m05AssignmentsDue")}</span>
                <span>
                  {row.stage === "SCHEDULED" && row.scheduledPublishAt
                    ? t("m05AssignmentsScheduledAt", {
                        time: text.due(
                          row.scheduledPublishAt,
                          row.class.timezone,
                        ),
                      })
                    : text.due(row.dueAt, row.class.timezone)}
                  {failure ? (
                    <span className="block font-medium">
                      {t(failure.message)}{" "}
                      <span className="underline underline-offset-2">
                        {t(failure.action)}
                      </span>
                    </span>
                  ) : null}
                  {remaining ? (
                    <span
                      className={cn(
                        "block font-medium",
                        remaining.past
                          ? "text-destructive"
                          : remaining.soon
                            ? "text-amber-700 dark:text-amber-300"
                            : "text-foreground/80",
                      )}
                    >
                      {remaining.text}
                    </span>
                  ) : null}
                </span>
              </p>
              {issued ? (
                <SubmissionProgress
                  counts={row.counts}
                  className="max-lg:pl-13"
                />
              ) : (
                <span className="hidden lg:block" />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
