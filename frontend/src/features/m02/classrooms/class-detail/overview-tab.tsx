"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  PartyPopper,
  Pencil,
} from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import { ScheduleSummary } from "../schedule-fields";
import {
  tabHref,
  type ClassDetail,
  type ClassStats,
  type LifecycleAction,
} from "./types";

type Step = {
  key: string;
  label: string;
  done: boolean;
  href?: string;
  action?: LifecycleAction;
};

export function OverviewTab({
  detail,
  stats,
  onAction,
}: {
  detail: ClassDetail;
  stats: ClassStats | null;
  onAction: (action: LifecycleAction) => void;
}) {
  const t = useTranslations();
  const editable = detail.status === "DRAFT" || detail.status === "ACTIVE";
  const hasSchedule = Boolean(
    detail.plannedWeekdays?.length ||
    detail.expectedStart ||
    detail.plannedSessions,
  );
  const steps: Step[] = [];
  if (editable) {
    steps.push(
      {
        key: "schedule",
        label: t("m02ClassroomsStepAddSchedule"),
        done: hasSchedule,
        href: tabHref("cai-dat", "lich-hoc"),
      },
      {
        key: "image",
        label: t("m02ClassroomsStepAddImage"),
        done: Boolean(detail.imageAssetId),
        href: tabHref("cai-dat", "anh-lop"),
      },
    );
    if (detail.status === "DRAFT")
      steps.push({
        key: "activate",
        label: t("m02ClassroomsStepActivate"),
        done: false,
        action: "activate",
      });
    else {
      steps.push({
        key: "admission",
        label: t("m02ClassroomsStepOpenAdmission"),
        done: detail.admissionStatus === "OPEN",
        href: tabHref("tuyen-sinh"),
      });
      if (stats?.pendingApplications)
        steps.push({
          key: "review",
          label: t("m02ClassroomsStepReviewApplications", {
            count: stats.pendingApplications,
          }),
          done: false,
          href: tabHref("tuyen-sinh"),
        });
    }
  }
  const todo = steps.filter((step) => !step.done).length;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {steps.length > 0 && (
        <Card
          title={t("m02ClassroomsNextSteps")}
          className="lg:col-span-2"
          aside={
            <span className="text-xs text-muted-foreground tabular-nums">
              {steps.length - todo}/{steps.length}
            </span>
          }
        >
          {todo === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <PartyPopper aria-hidden className="size-4 text-primary" />
              {t("m02ClassroomsStepAllDone")}
            </p>
          ) : (
            <ol className="grid gap-1">
              {steps.map((step) => (
                <li
                  key={step.key}
                  className="flex min-h-10 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/60"
                >
                  {step.done ? (
                    <CheckCircle2
                      aria-label={t("m02ClassroomsStepDone")}
                      className="size-5 shrink-0 text-primary"
                    />
                  ) : (
                    <Circle
                      aria-hidden
                      className="size-5 shrink-0 text-muted-foreground/60"
                    />
                  )}
                  <span
                    className={cn(
                      "flex-1 text-sm",
                      step.done
                        ? "text-muted-foreground line-through decoration-muted-foreground/40"
                        : "font-medium",
                    )}
                  >
                    {step.label}
                  </span>
                  {!step.done && step.href && (
                    <Link
                      href={step.href}
                      scroll={false}
                      aria-label={step.label}
                      className={buttonVariants({
                        variant: "ghost",
                        size: "icon-sm",
                      })}
                    >
                      <ArrowRight aria-hidden />
                    </Link>
                  )}
                  {!step.done && step.action && (
                    <Button size="sm" onClick={() => onAction(step.action!)}>
                      {t("m02ClassroomsActivate")}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>
      )}

      <Card
        title={t("m02ClassroomsEnrollment")}
        className={cn(steps.length === 0 && "lg:col-span-1")}
      >
        {stats ? <Enrollment stats={stats} /> : <Skeleton className="h-32" />}
      </Card>

      <Card
        title={t("m02ClassroomsPlannedSchedule")}
        className={cn(steps.length === 0 ? "lg:col-span-2" : "lg:col-span-1")}
        aside={
          editable ? (
            <Link
              href={tabHref("cai-dat", "lich-hoc")}
              scroll={false}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <Pencil aria-hidden />
              {t("m02ClassroomsEditSchedule")}
            </Link>
          ) : null
        }
      >
        <ScheduleSummary
          bare
          value={{
            weekdays: detail.plannedWeekdays ?? [],
            startTime: detail.plannedStartTime ?? "",
            endTime: detail.plannedEndTime ?? "",
            timezone: detail.timezone,
            expectedStart: detail.expectedStart?.slice(0, 10) ?? "",
            expectedEnd: detail.expectedEnd?.slice(0, 10) ?? "",
            sessions: detail.plannedSessions
              ? String(detail.plannedSessions)
              : "",
            autoEnd: false,
          }}
        />
      </Card>

      <Card
        title={t("m02ClassroomsDescription")}
        className={cn(steps.length === 0 ? "lg:col-span-3" : "lg:col-span-2")}
        aside={
          editable ? (
            <Link
              href={tabHref("cai-dat", "thong-tin")}
              scroll={false}
              className={buttonVariants({ variant: "ghost", size: "sm" })}
            >
              <Pencil aria-hidden />
              {t("m02ClassroomsEditInfo")}
            </Link>
          ) : null
        }
      >
        <p
          className={cn(
            "max-w-3xl text-sm whitespace-pre-line",
            detail.description
              ? "text-foreground/90"
              : "text-muted-foreground italic",
          )}
        >
          {detail.description || t("m02ClassroomsNoDescription")}
        </p>
      </Card>
    </div>
  );
}

function Enrollment({ stats }: { stats: ClassStats }) {
  const t = useTranslations();
  const percent = stats.capacity
    ? Math.min(100, Math.round((stats.occupied / stats.capacity) * 100))
    : 0;
  const rows = [
    [t("m02ClassroomsTabStudents"), stats.members, tabHref("hoc-vien")],
    [
      t("m02ClassroomsPending"),
      stats.pendingApplications,
      tabHref("tuyen-sinh"),
    ],
    [t("m02ClassroomsHolds"), stats.liveHolds, tabHref("tuyen-sinh")],
    [t("m02ClassroomsWaiting"), stats.waiting, tabHref("tuyen-sinh")],
  ] as const;
  return (
    <div className="grid gap-4">
      <div>
        <p className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-semibold tabular-nums">
            {stats.occupied}
            <span className="text-base font-normal text-muted-foreground">
              /{stats.capacity}
            </span>
          </span>
          <span className="text-sm text-muted-foreground">
            {t("m02ClassroomsSeatsLeft", { count: stats.available })}
          </span>
        </p>
        <div
          role="progressbar"
          aria-label={t("m02ClassroomsEnrollmentValue", {
            occupied: stats.occupied,
            capacity: stats.capacity,
          })}
          aria-valuemin={0}
          aria-valuemax={stats.capacity}
          aria-valuenow={stats.occupied}
          className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className={cn(
              "h-full rounded-full bg-primary transition-[width]",
              percent >= 100 && "bg-amber-500",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      <ul className="grid gap-0.5 text-sm">
        {rows.map(([label, value, href]) => (
          <li key={label}>
            <Link
              href={href}
              scroll={false}
              className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-muted"
            >
              <span className="text-muted-foreground">{label}</span>
              <span className="font-medium tabular-nums">{value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Card({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border bg-card p-5 text-card-foreground shadow-xs",
        className,
      )}
    >
      <div className="mb-3 flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
