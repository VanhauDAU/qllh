"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { BookOpenCheck, ChevronRight } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { useQuizLabels } from "../quiz/labels";
import { memberAssignmentHref } from "../shared/links";
import { AssignmentDue, AssignmentStatus } from "./assignment-labels";
import { assignmentGroup, type AssignmentGroup } from "./submission-view";
import { loadAssignments, type StudentAssignmentCard } from "./submissions-api";
import {
  useAssignmentClock,
  useAssignmentResource,
} from "./use-assignment-resource";
import { SubmissionLoadError, SubmissionSkeleton } from "./submission-loading";

const groups = [
  ["todo", "m05SubmissionsTodo", "m05SubmissionsEmptyTodo"],
  ["submitted", "m05SubmissionsSubmitted", "m05SubmissionsEmptySubmitted"],
  ["returned", "m05SubmissionsReturned", "m05SubmissionsEmptyReturned"],
] as const;

export function MemberAssignmentsSection({
  membershipId,
}: {
  classId: string;
  membershipId: string;
}) {
  return (
    <MemberAssignmentsList key={membershipId} membershipId={membershipId} />
  );
}

export function MemberAssignmentsList({
  membershipId,
  timeZone,
}: {
  membershipId?: string;
  timeZone?: string;
}) {
  const t = useTranslations();
  const load = useCallback(() => loadAssignments(membershipId), [membershipId]);
  const { state, refresh } = useAssignmentResource(load);
  useLiveRefresh(["assignments", "grading"], refresh);
  return (
    <section>
      {membershipId ? null : <PageHeader title={t("navAssignments")} />}
      {!state ? (
        <SubmissionSkeleton />
      ) : state.ok ? (
        <AssignmentCards
          items={state.data.items}
          dbTime={state.data.now}
          timeZone={timeZone}
          embedded={Boolean(membershipId)}
        />
      ) : (
        <SubmissionLoadError code={state.code} onRetry={refresh} />
      )}
    </section>
  );
}

function AssignmentCards({
  items,
  dbTime,
  embedded,
  timeZone,
}: {
  items: StudentAssignmentCard[];
  dbTime: string;
  embedded: boolean;
  timeZone?: string;
}) {
  const t = useTranslations();
  const quizLabels = useQuizLabels();
  const now = useAssignmentClock(dbTime);
  const [active, setActive] = useState<AssignmentGroup>("todo");
  const [classId, setClassId] = useState("");
  const classes = new Map(items.map((item) => [item.classId, item.className]));
  const scoped =
    classId && classes.has(classId)
      ? items.filter((item) => item.classId === classId)
      : items;
  const retryAvailable = ({ quizRetry }: StudentAssignmentCard) =>
    quizRetry &&
    (!quizRetry.until || now.getTime() <= Date.parse(quizRetry.until));
  const grouped = {
    todo: scoped.filter(
      (item) => assignmentGroup(item.label) === "todo" || retryAvailable(item),
    ),
    submitted: scoped.filter(
      (item) => assignmentGroup(item.label) === "submitted",
    ),
    returned: scoped.filter(
      (item) => assignmentGroup(item.label) === "returned",
    ),
  };
  const visible = grouped[active];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t("navAssignments")}
        >
          {groups.map(([id, key]) => (
            <Button
              key={id}
              variant={active === id ? "secondary" : "outline"}
              size="sm"
              aria-pressed={active === id}
              className={cn(
                "min-h-11 rounded-full px-3",
                active === id && "border border-primary/35 text-primary",
              )}
              onClick={() => setActive(id)}
            >
              {t(key)}{" "}
              <span className="tabular-nums">{grouped[id].length}</span>
            </Button>
          ))}
        </div>
        {!embedded && classes.size > 1 ? (
          <select
            className="min-h-11 max-w-full rounded-lg border bg-card px-3 text-sm"
            aria-label={t("m05SubmissionsClassFilter")}
            value={classes.has(classId) ? classId : ""}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">{t("m05SubmissionsAllClasses")}</option>
            {[...classes].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      {visible.length ? (
        <ul className="grid gap-2.5">
          {visible.map((item) => {
            const label =
              item.label === "NOT_SUBMITTED" &&
              item.dueAt &&
              Date.parse(item.dueAt) < now.getTime()
                ? "OVERDUE"
                : item.label;
            return (
              <li key={item.assignmentId} className="min-w-0">
                <Link
                  href={memberAssignmentHref(item.assignmentId)}
                  className={cn(
                    "group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border bg-card px-3.5 py-3 shadow-xs transition-colors hover:border-primary/45 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
                    label === "RESUBMIT" &&
                      "border-amber-400/70 bg-amber-50/70 dark:bg-amber-400/10",
                  )}
                >
                  <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary sm:size-10">
                    <BookOpenCheck aria-hidden className="size-5" />
                  </span>
                  <div className="grid min-w-0 gap-0.5">
                    <p className="font-semibold wrap-anywhere">{item.title}</p>
                    <p className="text-sm text-muted-foreground wrap-anywhere">
                      {item.className}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
                      <AssignmentDue
                        dueAt={item.dueAt}
                        now={now}
                        timeZone={timeZone ?? item.timezone}
                      />
                      <AssignmentStatus label={label} />
                      {retryAvailable(item) && (
                        <span className="font-medium text-primary">
                          {quizLabels.retryAttempt} ·{" "}
                          {quizLabels.remainingAttempts.toLowerCase()}{" "}
                          {item.quizRetry?.remaining}
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronRight
                    aria-hidden
                    className="size-4 text-muted-foreground group-hover:text-primary"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <DataPanel>
          <EmptyState
            title={t(groups.find(([id]) => id === active)![2])}
            mascot="empty"
          />
        </DataPanel>
      )}
    </div>
  );
}
