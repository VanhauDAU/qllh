"use client";

import { useLocale, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { QueryLink } from "@/features/portals/shared/query-link";
import { formatDateTime } from "@/lib/format";
import { useQuizLabels } from "../../quiz/labels";
import { useAssignmentText } from "../labels";
import type { AssignmentDetailView } from "../types";
import type { TargetFilter } from "./targets-tab";

export const submissionsHref = (filter?: TargetFilter) =>
  filter && filter !== "all" ? `?tab=bai-nop&loc=${filter}` : "?tab=bai-nop";

/** Tổng quan: tình hình nộp bài, việc cần chú ý, thông tin giao bài. */
export function OverviewTab({ detail }: { detail: AssignmentDetailView }) {
  const t = useTranslations();
  const quizLabels = useQuizLabels();
  const locale = useLocale();
  const text = useAssignmentText();
  const { counts } = detail;
  const zone = detail.class.timezone;
  const missing = Math.max(counts.assigned - counts.submitted, 0);
  const overdue =
    detail.dueAt !== null && Date.parse(detail.dueAt) <= Date.parse(detail.now);
  const tiles: Array<{
    label: string;
    value: string;
    filter: TargetFilter;
    warn?: boolean;
  }> = [
    {
      label: t("m05AssignmentsTileSubmitted"),
      value: `${counts.submitted}/${counts.assigned}`,
      filter: "submitted",
    },
    {
      label: t("m05AssignmentsTileMissing"),
      value: String(missing),
      filter: "missing",
      warn: overdue && missing > 0,
    },
    {
      label: t("m05AssignmentsTileUngraded"),
      value: String(counts.ungraded),
      filter: "ungraded",
      warn: counts.ungraded > 0,
    },
    {
      label: t("m05AssignmentsTileReturned"),
      value: String(counts.returned),
      filter: "returned",
    },
  ];
  const attention = [
    counts.disputes
      ? {
          text: t("m05AssignmentsTodoDisputes", { count: counts.disputes }),
          href: submissionsHref("disputes"),
        }
      : null,
    detail.hasPendingRevision
      ? {
          text: t("m05AssignmentsPendingRevisionHint"),
          href: "?tab=de-bai",
        }
      : null,
    counts.late
      ? {
          text: t("m05AssignmentsLateCount", { count: counts.late }),
          href: submissionsHref("late"),
        }
      : null,
  ].filter((item) => item !== null);
  const facts: Array<[string, string]> = [
    [
      t("m05AssignmentsAudience"),
      text.audience(detail.scope, counts.assigned, detail.stage),
    ],
    [t("m05AssignmentsDue"), text.due(detail.dueAt, zone)],
    ...(detail.dueAt
      ? ([
          [
            t("m05AssignmentsAllowLate"),
            detail.allowLate ? t("m05AssignmentsYes") : t("m05AssignmentsNo"),
          ],
        ] as Array<[string, string]>)
      : []),
    [
      t("m05AssignmentsForms"),
      detail.content.quiz && !detail.allowedForms.length
        ? quizLabels.onScreen
        : text.forms(detail.allowedForms),
    ],
    [
      t("m05AssignmentsGrading"),
      text.grade(detail.content.gradeMode, detail.content.maxScore),
    ],
    [
      t("m05AssignmentsLesson"),
      detail.lesson
        ? [detail.lesson.code, detail.lesson.title].filter(Boolean).join(" · ")
        : t("m05AssignmentsNoLesson"),
    ],
    [
      t("m05AssignmentsPublishedAt"),
      formatDateTime(detail.publishedAt, locale, zone),
    ],
  ];
  return (
    <div className="grid grid-cols-1 gap-4">
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <li key={tile.filter}>
            <QueryLink
              href={submissionsHref(tile.filter)}
              className="block h-full rounded-xl border bg-card p-3 shadow-xs transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-4"
            >
              <span className="block text-sm text-muted-foreground">
                {tile.label}
              </span>
              <span
                className={cn(
                  "mt-1 block text-2xl font-semibold tabular-nums",
                  tile.warn && "text-amber-700 dark:text-amber-300",
                )}
              >
                {tile.value}
              </span>
            </QueryLink>
          </li>
        ))}
      </ul>
      {attention.length ? (
        <DataPanel title={t("m05AssignmentsAttention")}>
          <ul className="divide-y">
            {attention.map((item) => (
              <li key={item.href}>
                <QueryLink
                  href={item.href}
                  className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
                >
                  {item.text}
                  <ChevronRight
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                </QueryLink>
              </li>
            ))}
          </ul>
        </DataPanel>
      ) : null}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <DataPanel title={t("m05AssignmentsInfo")}>
          <dl className="grid gap-x-4 gap-y-3 p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
            {facts.map(([label, value]) => (
              <div key={label} className="sm:contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </DataPanel>
        {detail.dueChanges.length ? (
          <DataPanel title={t("m05AssignmentsDueHistory")}>
            <ol className="max-h-96 divide-y overflow-y-auto">
              {detail.dueChanges.map((change) => (
                <li key={change.id} className="grid gap-0.5 px-4 py-3 text-sm">
                  <p className="font-medium">
                    {change.studentName
                      ? `${change.studentName}: `
                      : `${t("m05AssignmentsWholeClass")}: `}
                    {text.due(change.fromDueAt, zone)} →{" "}
                    {text.due(change.toDueAt, zone)}
                  </p>
                  {change.reason ? (
                    <p className="break-words">{change.reason}</p>
                  ) : null}
                  <p className="text-xs text-muted-foreground">
                    {[
                      formatDateTime(change.createdAt, locale, zone),
                      change.actor,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </li>
              ))}
            </ol>
          </DataPanel>
        ) : null}
      </div>
    </div>
  );
}
