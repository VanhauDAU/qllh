"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Ban,
  CalendarClock,
  CirclePlay,
  Copy,
  FileText,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  MoreHorizontal,
  NotebookPen,
  PencilLine,
  Settings2,
  Trash2,
  Undo2,
  UserPlus,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { ActionDialog } from "@/features/portals/shared/action-dialog";
import {
  BackButton,
  forgetCurrentPage,
} from "@/features/portals/shared/back-navigation";
import { QueryLink } from "@/features/portals/shared/query-link";
import { pickTab, SectionTabs } from "@/features/portals/shared/section-tabs";
import { useLiveRouterRefresh } from "@/features/realtime/use-live-refresh";
import { apiRequest } from "@/lib/api-client";
import { formatDateTime } from "@/lib/format";
import {
  assignmentEditorHref,
  ASSIGNMENTS_PATH,
  classAssignmentsHref,
} from "../../shared/links";
import { SubmissionProgress } from "../assignment-list";
import { CopyAssignmentDialog } from "../create-dialog";
import { KIND_ICON, StageBadge, useAssignmentText } from "../labels";
import { assignmentApi, type AssignmentDetailView } from "../types";
import { ContentTab } from "./content-tab";
import { DetailDialog, type DetailAction } from "./detail-dialogs";
import { OverviewTab, submissionsHref } from "./overview-tab";
import { SettingsTab } from "./settings-tab";
import { TargetsTab } from "./targets-tab";

/**
 * Trang một bài đã giao (thiết kế 12.1): đầu trang nói ngay bài của lớp nào,
 * còn hạn bao lâu, bao nhiêu người đã nộp, và một nút cho việc nên làm tiếp.
 */
export function AssignmentDetailScreen({
  detail,
}: {
  detail: AssignmentDetailView;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const text = useAssignmentText();
  const params = useSearchParams();
  const router = useRouter();
  const [action, setAction] = useState<DetailAction | "copy" | "trash" | null>(
    null,
  );
  useLiveRouterRefresh(["assignments", "grading"]);
  const { stage, counts } = detail;
  const zone = detail.class.timezone;
  const Icon = KIND_ICON[detail.kind];
  const open = detail.writable && stage === "OPEN";
  const closed = detail.writable && stage === "CLOSED";
  const remaining =
    stage === "OPEN" ? text.remaining(detail.dueAt, detail.now) : null;
  const tabs = [
    {
      id: "tong-quan",
      label: t("m05AssignmentsTabOverview"),
      icon: LayoutDashboard,
    },
    {
      id: "bai-nop",
      label: t("m05AssignmentsTabSubmissions"),
      icon: Inbox,
      badge: counts.ungraded ? String(counts.ungraded) : undefined,
    },
    { id: "de-bai", label: t("m05AssignmentsTabContent"), icon: FileText },
    { id: "cai-dat", label: t("m05AssignmentsTabSettings"), icon: Settings2 },
  ];
  const tab = pickTab(tabs, params.get("tab") ?? undefined);

  // Một nút chính theo tình huống: có bài chờ chấm → xem bài nộp; hết hạn →
  // đổi hạn; đã đóng → mở lại; đã thu hồi → nhân bản.
  const primary =
    counts.ungraded && stage !== "WITHDRAWN" ? (
      <QueryLink
        href={submissionsHref("ungraded")}
        className={cn(buttonVariants(), "min-h-11")}
      >
        <Inbox aria-hidden />
        {t("m05AssignmentsSeeUngraded", { count: counts.ungraded })}
      </QueryLink>
    ) : closed ? (
      <Button className="min-h-11" onClick={() => setAction("reopen")}>
        <CirclePlay aria-hidden />
        {t("m05AssignmentsReopen")}
      </Button>
    ) : open && detail.hasPendingRevision ? (
      <Link
        href={assignmentEditorHref(detail.id)}
        className={cn(buttonVariants(), "min-h-11")}
      >
        <PencilLine aria-hidden />
        {t("m05AssignmentsContinueRevision")}
      </Link>
    ) : open ? (
      <Button className="min-h-11" onClick={() => setAction("due")}>
        <CalendarClock aria-hidden />
        {t("m05AssignmentsChangeDue")}
      </Button>
    ) : (
      <Button className="min-h-11" onClick={() => setAction("copy")}>
        <Copy aria-hidden />
        {t("m05AssignmentsCopy")}
      </Button>
    );

  return (
    <div>
      <BackButton
        fallbackHref={ASSIGNMENTS_PATH}
        fallbackLabel={t("navAssignments")}
      />
      <section className="mb-6 overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div className="relative flex flex-col gap-4 bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 sm:p-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 items-start gap-3 max-lg:pr-12 sm:gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary sm:size-14">
              <Icon aria-hidden className="size-6 sm:size-7" />
            </span>
            <div className="min-w-0 space-y-1.5">
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">{detail.code}</span> ·{" "}
                {text.kind(detail.kind)}
              </p>
              <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">
                {detail.title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-muted-foreground">
                <StageBadge stage={stage} />
                <Link
                  href={classAssignmentsHref(detail.class.id)}
                  className="inline-flex min-w-0 items-center gap-1.5 hover:text-foreground hover:underline"
                >
                  <GraduationCap aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">{detail.class.name}</span>
                </Link>
                {detail.lesson ? (
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <NotebookPen aria-hidden className="size-4 shrink-0" />
                    <span className="truncate">
                      {detail.lesson.title || detail.lesson.code}
                    </span>
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock aria-hidden className="size-4 shrink-0" />
                  <span>
                    {text.due(detail.dueAt, zone)}
                    {remaining ? (
                      <span
                        className={cn(
                          "ml-1.5 font-medium",
                          remaining.past
                            ? "text-destructive"
                            : remaining.soon
                              ? "text-amber-700 dark:text-amber-300"
                              : "text-foreground",
                        )}
                      >
                        {remaining.text}
                      </span>
                    ) : null}
                  </span>
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-col gap-3 lg:w-64">
            <div className="flex gap-2 [&>*:first-child]:flex-1">
              {primary}
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      variant="outline"
                      size="icon"
                      className="size-11 bg-background max-lg:absolute max-lg:top-4 max-lg:right-4 sm:max-lg:top-6 sm:max-lg:right-6"
                      aria-label={t("m05AssignmentsMoreActions")}
                    />
                  }
                >
                  <MoreHorizontal aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {open ? (
                    <>
                      <DropdownMenuItem
                        render={<Link href={assignmentEditorHref(detail.id)} />}
                      >
                        <PencilLine aria-hidden />
                        {t("m05AssignmentsEditContent")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setAction("due")}>
                        <CalendarClock aria-hidden />
                        {t("m05AssignmentsChangeDue")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setAction("assign")}>
                        <UserPlus aria-hidden />
                        {t("m05AssignmentsAssignMore")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  <DropdownMenuItem onClick={() => setAction("copy")}>
                    <Copy aria-hidden />
                    {t("m05AssignmentsCopy")}
                  </DropdownMenuItem>
                  {open || closed ? (
                    <>
                      <DropdownMenuSeparator />
                      {open ? (
                        <DropdownMenuItem onClick={() => setAction("close")}>
                          <Ban aria-hidden />
                          {t("m05AssignmentsClose")}
                        </DropdownMenuItem>
                      ) : null}
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setAction("withdraw")}
                      >
                        <Undo2 aria-hidden />
                        {t("m05AssignmentsWithdraw")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  {detail.writable ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setAction("trash")}
                      >
                        <Trash2 aria-hidden />
                        {t("m05AssignmentsDelete")}
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <SubmissionProgress counts={counts} />
          </div>
        </div>
        {stage === "WITHDRAWN" || stage === "CLOSED" ? (
          <p className="border-t px-4 py-3 text-sm sm:px-6">
            {stage === "WITHDRAWN"
              ? t("m05AssignmentsWithdrawnAt", {
                  time: formatDateTime(detail.withdrawnAt, locale, zone),
                })
              : t("m05AssignmentsClosedAt", {
                  time: formatDateTime(detail.closedAt, locale, zone),
                })}
            {detail.withdrawReason ? ` ${detail.withdrawReason}` : null}
          </p>
        ) : null}
      </section>
      <SectionTabs
        tabs={tabs}
        active={tab}
        label={detail.title}
        variant="pills"
        shallow
      />
      {tab === "tong-quan" ? <OverviewTab detail={detail} /> : null}
      {tab === "bai-nop" ? (
        <TargetsTab detail={detail} onAssign={() => setAction("assign")} />
      ) : null}
      {tab === "de-bai" ? <ContentTab detail={detail} /> : null}
      {tab === "cai-dat" ? (
        <SettingsTab detail={detail} onAction={setAction} />
      ) : null}
      {action === "copy" ? (
        <CopyAssignmentDialog
          assignment={{
            id: detail.id,
            title: detail.title,
            code: detail.code,
            classId: detail.class.id,
          }}
          onOpenChange={() => setAction(null)}
        />
      ) : action === "trash" ? (
        <ActionDialog
          open
          onOpenChange={() => setAction(null)}
          title={t("m05AssignmentsDeleteTitle")}
          description={t("m05AssignmentsDeletePublishedHint")}
          submitLabel={t("m05AssignmentsDelete")}
          successText={t("m05AssignmentsDeleted")}
          destructive
          reason={false}
          onSubmit={async () => {
            const result = await apiRequest(assignmentApi(detail.id), {
              method: "DELETE",
              body: { expectedVersion: detail.version },
            });
            if (result.ok || result.code === "ASSIGNMENT_NOT_FOUND") {
              forgetCurrentPage();
              router.replace(ASSIGNMENTS_PATH);
              return { ok: true, data: null };
            }
            return result;
          }}
        />
      ) : action ? (
        <DetailDialog
          action={action}
          detail={detail}
          onOpenChange={() => setAction(null)}
        />
      ) : null}
    </div>
  );
}
