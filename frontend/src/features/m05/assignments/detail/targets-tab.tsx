"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  CalendarPlus,
  MoreHorizontal,
  RotateCcw,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { formatScore, type SubmissionLabel } from "@qllh/domain/client";
import { Badge } from "@qllh/ui/components/badge";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { LoadError } from "@/features/m02/classrooms/list-parts";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import { DataPanel, EmptyState } from "@/features/portals/shared/data-panel";
import { QueryLink } from "@/features/portals/shared/query-link";
import { TabScroller } from "@/features/portals/shared/tab-scroller";
import { useLiveRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest, useErrorText } from "@/lib/api-client";
import { useApiQuery } from "@/lib/api-query";
import { formatDateTime } from "@/lib/format";
import { gradingHref, GRADING_ENABLED } from "../../shared/links";
import { ExtendDueDialog } from "../../submissions/extend-due-dialog";
import { ResubmitDialog } from "../../submissions/resubmit-dialog";
import { AssignmentListSkeleton } from "../assignments-browser";
import { useAssignmentText } from "../labels";
import {
  assignmentApi,
  type AssignmentDetailView,
  type AssignmentTargetView,
} from "../types";
import { submissionsHref } from "./overview-tab";

/** Cùng cách đếm với máy chủ: đang chờ nộp lại thì tính là chưa nộp. */
const hasSubmitted = (row: AssignmentTargetView) =>
  row.attemptId !== null && row.label !== "RESUBMIT";

/** Bộ lọc bài nộp (`?loc=`); "withdrawn" gồm người đã bị bỏ giao. */
export const TARGET_FILTERS = {
  all: (row) => !row.revokedAt,
  missing: (row) => !row.revokedAt && !hasSubmitted(row),
  submitted: (row) => !row.revokedAt && hasSubmitted(row),
  ungraded: (row) => !row.revokedAt && row.needsGrading,
  returned: (row) => !row.revokedAt && row.label === "RETURNED",
  late: (row) => !row.revokedAt && hasSubmitted(row) && row.late,
  disputes: (row) => row.disputePending,
  withdrawn: (row) => row.revokedAt !== null,
} satisfies Record<string, (row: AssignmentTargetView) => boolean>;
export type TargetFilter = keyof typeof TARGET_FILTERS;
const FILTERS = Object.keys(TARGET_FILTERS) as TargetFilter[];
/** Các bộ lọc này chỉ hiện khi có người thuộc nhóm. */
const OPTIONAL = new Set<TargetFilter>(["late", "disputes", "withdrawn"]);

const LABEL_TONE: Partial<Record<SubmissionLabel, string>> = {
  OVERDUE: "bg-destructive/10 text-destructive",
  SUBMITTED: "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200",
  SUBMITTED_LATE:
    "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  RESUBMIT:
    "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  RETURNED:
    "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200",
};

/** Tab Bài nộp: ai đã nộp, ai chưa, kết quả; giao thêm và bỏ giao từng người. */
export function TargetsTab({
  detail,
  onAssign,
}: {
  detail: AssignmentDetailView;
  onAssign: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const text = useAssignmentText();
  const errorText = useErrorText();
  const router = useRouter();
  const params = useSearchParams();
  const [revoking, setRevoking] = useState<AssignmentTargetView | null>(null);
  const [extending, setExtending] = useState<AssignmentTargetView | null>(null);
  const [resubmitting, setResubmitting] = useState<AssignmentTargetView | null>(
    null,
  );
  const query = useApiQuery<{ items: AssignmentTargetView[] }>(
    // Phiên bản bài đổi (giao thêm, đổi hạn…) thì tải lại danh sách.
    assignmentApi(detail.id, "/targets"),
  );
  useLiveRefresh(["assignments", "grading"], () => query.refetch());
  const rows = query.data?.items;
  const raw = params.get("loc") as TargetFilter | null;
  const filter = raw && FILTERS.includes(raw) ? raw : "all";
  const canAssign = detail.writable && detail.stage === "OPEN";
  const zone = detail.class.timezone;
  if (query.isPending)
    return (
      <DataPanel>
        <AssignmentListSkeleton />
      </DataPanel>
    );
  if (!rows)
    return (
      <LoadError
        message={errorText(query.error?.code)}
        onRetry={() => void query.refetch()}
      />
    );
  const shown = rows.filter(TARGET_FILTERS[filter]);
  const refresh = () => {
    void query.refetch();
    router.refresh();
  };
  const grade = (row: AssignmentTargetView) => {
    if (!row.grade) return null;
    if (row.grade.mode === "NUMERIC" && row.grade.score !== null)
      return `${formatScore(row.grade.score)}/${formatScore(row.grade.maxScore ?? 0)}`;
    if (row.grade.mode === "PASS_FAIL")
      return t(row.grade.passed ? "m05Grade_PASSED" : "m05Grade_FAILED");
    return t("m05Grade_COMMENTED");
  };
  return (
    <DataPanel>
      <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center sm:p-4">
        <TabScroller
          label={t("m05AssignmentsStageFilter")}
          className="min-w-0 flex-1"
        >
          <ul className="flex min-w-max gap-1.5">
            {FILTERS.map((id) => {
              const count = rows.filter(TARGET_FILTERS[id]).length;
              const active = id === filter;
              if (OPTIONAL.has(id) && !count && !active) return null;
              return (
                <li key={id}>
                  <QueryLink
                    href={submissionsHref(id)}
                    replace
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-background hover:bg-muted",
                    )}
                  >
                    {t(`m05AssignmentsFilter_${id}`)}
                    <span className="text-xs tabular-nums">{count}</span>
                  </QueryLink>
                </li>
              );
            })}
          </ul>
        </TabScroller>
        {canAssign ? (
          <Button variant="outline" className="min-h-11" onClick={onAssign}>
            <UserPlus aria-hidden />
            {t("m05AssignmentsAssignMore")}
          </Button>
        ) : null}
      </div>
      {shown.length ? (
        <ul className="divide-y">
          {shown.map((row) => {
            const result = grade(row);
            const canRevoke =
              detail.writable && !row.revokedAt && detail.stage !== "WITHDRAWN";
            // Gia hạn và nộp lại chỉ khi bài còn nhận (máy chủ kiểm lại).
            const canAdjust = canRevoke && detail.stage === "OPEN";
            return (
              <li
                key={row.id}
                className="flex items-center gap-3 px-3 py-2.5 sm:px-4"
              >
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 lg:gap-x-4 lg:grid-cols-[minmax(0,1fr)_9rem_minmax(0,14rem)_6rem]">
                  <div className="min-w-0">
                    <p className="font-medium break-words">
                      {row.student.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {row.student.studentCode}
                      {row.student.status === "PAUSED"
                        ? ` · ${t("m05AssignmentsPaused")}`
                        : null}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1 lg:justify-start">
                    <Badge
                      variant="secondary"
                      className={cn(
                        "border-transparent font-medium",
                        row.revokedAt ? undefined : LABEL_TONE[row.label],
                      )}
                    >
                      {row.revokedAt
                        ? t("m05AssignmentsRevoked")
                        : t(`m05SubmissionState_${row.label}`)}
                    </Badge>
                    {row.disputePending ? (
                      <Badge variant="destructive">
                        {t("m05AssignmentsDispute")}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {row.submittedAt
                      ? t("m05AssignmentsSubmittedAt", {
                          time: formatDateTime(row.submittedAt, locale, zone),
                        })
                      : row.individualDueAt || row.label === "RESUBMIT"
                        ? t("m05AssignmentsOwnDueAt", {
                            time: text.due(row.dueAt, zone),
                          })
                        : null}
                  </p>
                  <p className="text-right text-sm font-semibold tabular-nums">
                    {result}
                  </p>
                </div>
                {GRADING_ENABLED && row.attemptId ? (
                  <Link
                    href={gradingHref(row.attemptId)}
                    className={buttonVariants({
                      variant: row.needsGrading ? "default" : "outline",
                      className: "min-h-11",
                    })}
                  >
                    {row.needsGrading
                      ? t("m05AssignmentsGrade")
                      : t("m05AssignmentsView")}
                  </Link>
                ) : null}
                {canRevoke ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11"
                          aria-label={t("m05AssignmentsStudentMenu", {
                            name: row.student.name,
                          })}
                        />
                      }
                    >
                      <MoreHorizontal aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {canAdjust ? (
                        <>
                          <DropdownMenuItem onClick={() => setExtending(row)}>
                            <CalendarPlus aria-hidden />
                            {t("m05SubmissionsExtend")}
                          </DropdownMenuItem>
                          {row.attemptId ? (
                            <DropdownMenuItem
                              onClick={() => setResubmitting(row)}
                            >
                              <RotateCcw aria-hidden />
                              {row.label === "RESUBMIT"
                                ? t("m05SubmissionsTeacherCancel")
                                : t("m05SubmissionsTeacherRequest")}
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuSeparator />
                        </>
                      ) : null}
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setRevoking(row)}
                      >
                        <UserMinus aria-hidden />
                        {t("m05AssignmentsRevoke")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={Users}
          mascot={rows.length ? "thinking" : "empty"}
          title={
            rows.length
              ? t("m05AssignmentsNoStudentFilter")
              : t("m05AssignmentsNoStudents")
          }
        />
      )}
      {extending ? (
        <ExtendDueDialog
          open
          assignmentId={detail.id}
          targets={[
            {
              id: extending.id,
              studentName: extending.student.name,
              dueAt: extending.dueAt,
            },
          ]}
          timeZone={zone}
          onOpenChange={() => setExtending(null)}
          onDone={refresh}
        />
      ) : null}
      {resubmitting ? (
        <ResubmitDialog
          open
          targetId={resubmitting.id}
          studentName={resubmitting.student.name}
          timeZone={zone}
          onOpenChange={() => setResubmitting(null)}
          onDone={refresh}
        />
      ) : null}
      {revoking ? (
        <ActionDialog
          open
          onOpenChange={() => setRevoking(null)}
          title={t("m05AssignmentsRevokeTitle", {
            name: revoking.student.name,
          })}
          description={t("m05AssignmentsRevokeHint")}
          submitLabel={t("m05AssignmentsRevoke")}
          successText={t("m05AssignmentsRevokeDone")}
          destructive
          reason={false}
          onSubmit={async () => {
            const result = await apiRequest(
              assignmentApi(
                detail.id,
                `/targets/${encodeURIComponent(revoking.id)}/revoke`,
              ),
              { body: {} },
            );
            if (result.ok) refresh();
            return result;
          }}
        />
      ) : null}
    </DataPanel>
  );
}
