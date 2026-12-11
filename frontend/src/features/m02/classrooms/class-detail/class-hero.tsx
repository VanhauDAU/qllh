"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  MapPin,
  MoreHorizontal,
  Play,
  RotateCcw,
  Trash2,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { cn } from "@qllh/ui/lib/utils";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { useFeeText } from "@/features/m02/admissions/admission-badge";
import { urlHost } from "../form-logic";
import { compactSchedule } from "../schedule-fields";
import { MascotStage, mascotStateForStatus } from "@/features/mascot";
import type { ClassDetail, LifecycleAction } from "./types";

/** Hành động chính theo trạng thái: chỉ một nút nổi bật, còn lại trong menu "⋯". */
const PRIMARY: Partial<
  Record<ClassDetail["status"], { action: LifecycleAction; icon: typeof Play }>
> = {
  DRAFT: { action: "activate", icon: Play },
  COMPLETED: { action: "reopen", icon: RotateCcw },
  ARCHIVED: { action: "restore", icon: ArchiveRestore },
};

export const ACTION_LABEL: Record<LifecycleAction, string> = {
  activate: "m02ClassroomsActivate",
  complete: "m02ClassroomsComplete",
  reopen: "m02ClassroomsReopen",
  archive: "m02ClassroomsArchive",
  restore: "m02ClassroomsRestore",
  delete: "m02ClassroomsDelete",
};

export function ClassHero({
  detail,
  onAction,
  onClone,
}: {
  detail: ClassDetail;
  onAction: (action: LifecycleAction) => void;
  onClone: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const feeText = useFeeText();
  // Điện thoại: chỉ lịch học ở ngoài, các thông tin khác gập lại (mặc định đóng).
  const [open, setOpen] = useState(false);
  const factsId = useId();
  const primary = PRIMARY[detail.status];
  const PrimaryIcon = primary?.icon;
  const schedule = compactSchedule(locale, detail);
  const day = (value: string) =>
    format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const dates =
    detail.expectedStart || detail.expectedEnd
      ? [detail.expectedStart, detail.expectedEnd]
          .map((value) => (value ? day(value) : "…"))
          .join(" – ")
      : null;
  const facts = [
    {
      icon: Clock,
      label: t("m02ClassroomsStepSchedule"),
      value: schedule ?? t("m02ClassroomsNoSchedule"),
      muted: !schedule,
    },
    {
      icon: CalendarDays,
      label: t("m02ClassroomsDates"),
      value:
        [
          dates,
          detail.plannedSessions
            ? t("m02ClassroomsSessionsCount", {
                count: detail.plannedSessions,
              })
            : null,
        ]
          .filter(Boolean)
          .join(" · ") || t("m02ClassroomsNoDates"),
      muted: !dates && !detail.plannedSessions,
    },
    {
      icon: detail.mode === "ONLINE" ? Video : MapPin,
      label: t("m02ClassroomsMode"),
      value:
        detail.mode === "ONLINE"
          ? [
              t("m02ClassroomsOnline"),
              detail.meetingUrl ? urlHost(detail.meetingUrl) : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : [t("m02ClassroomsInPerson"), detail.location]
              .filter(Boolean)
              .join(" · "),
    },
    {
      icon: Users,
      label: t("m02ClassroomsCapacity"),
      value: t("m02ClassroomsSeats", { count: detail.capacity }),
    },
    {
      icon: Wallet,
      label: t("m02ClassroomsFee"),
      value: feeText(detail.baseFee, detail.feeUnit),
    },
  ];

  return (
    <section
      data-mascot-area=""
      className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs"
    >
      {/* Điện thoại: Pinky thu nhỏ cạnh tên lớp (như trang lớp của học viên),
          để thanh tab lên sớm hơn. Dưới lg: nút "⋯" ghim góc phải, nút chính
          (nếu có) xuống hàng dưới để tên lớp không bị ép hẹp. */}
      <div className="relative flex flex-wrap items-center gap-3 border-b bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-4 sm:items-start lg:flex-nowrap sm:gap-4 sm:p-6">
        <MascotStage
          state={mascotStateForStatus(detail.status)}
          cheerKey={detail.status}
          size={104}
          className="max-sm:[&>.pinky]:[--mascot-size:64px]!"
        />
        <div className="min-w-0 flex-1 space-y-1 max-lg:pr-12 max-sm:basis-[calc(100%-4.75rem)] sm:max-lg:basis-[calc(100%-7.5rem)] sm:space-y-1.5">
          <Link
            href={`/giaovien/khoa-hoc/${encodeURIComponent(detail.course.id)}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground/80 ring-1 ring-foreground/5 hover:text-foreground"
          >
            <BookOpen aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{detail.course.name}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight break-words text-foreground sm:text-2xl">
              {detail.name}
            </h1>
            <StatusBadge status={detail.status} />
          </div>
          <p className="font-mono text-xs text-muted-foreground sm:text-sm">
            {detail.code}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-lg:contents">
          {primary && PrimaryIcon && (
            <Button
              className="min-h-11 hover:bg-[var(--primary-hover)]"
              onClick={() => onAction(primary.action)}
            >
              <PrimaryIcon aria-hidden />
              {t(ACTION_LABEL[primary.action])}
            </Button>
          )}
          {detail.status === "ACTIVE" && detail.meetingUrl && (
            <a
              href={detail.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
            >
              <Video aria-hidden className="size-4" />
              {t("m02ClassroomsOpenMeeting")}
            </a>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 bg-background max-lg:absolute max-lg:top-4 max-lg:right-4 sm:max-lg:top-6 sm:max-lg:right-6"
                  aria-label={t("m02ClassroomsMoreActions", {
                    name: detail.name,
                  })}
                />
              }
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={onClone}>
                <Copy aria-hidden />
                {t("m02ClassroomsClone")}
              </DropdownMenuItem>
              {detail.status === "ACTIVE" && (
                <DropdownMenuItem onClick={() => onAction("complete")}>
                  <CheckCircle2 aria-hidden />
                  {t("m02ClassroomsComplete")}
                </DropdownMenuItem>
              )}
              {detail.status === "COMPLETED" && (
                <DropdownMenuItem onClick={() => onAction("archive")}>
                  <Archive aria-hidden />
                  {t("m02ClassroomsArchive")}
                </DropdownMenuItem>
              )}
              {detail.status === "DRAFT" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => onAction("delete")}
                  >
                    <Trash2 aria-hidden />
                    {t("m02ClassroomsDelete")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {/* Điện thoại: một hàng bấm được — lịch học + nút mở/thu thông tin. */}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={factsId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-14 w-full items-center gap-2.5 px-4 py-2.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:hidden"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Clock aria-hidden className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted-foreground">
            {facts[0]!.label}
          </span>
          <span
            className={cn(
              "block text-sm font-medium break-words",
              facts[0]!.muted && "font-normal text-muted-foreground",
            )}
          >
            {facts[0]!.value}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          {t(open ? "m02ClassroomsInfoLess" : "m02ClassroomsInfoMore")}
          <ChevronDown
            aria-hidden
            className={cn(
              "size-4 transition-transform motion-reduce:transition-none",
              open && "rotate-180",
            )}
          />
        </span>
      </button>
      <ul
        id={factsId}
        className={cn(
          "gap-x-6 gap-y-3 px-4 pb-4 sm:grid sm:grid-cols-2 sm:gap-y-4 sm:p-6 xl:flex xl:flex-wrap xl:gap-x-8",
          open ? "grid" : "hidden",
        )}
      >
        {facts.map(({ icon: Icon, label, value, muted }, index) => (
          <li
            key={label}
            className={cn(
              "flex min-w-0 items-center gap-2.5",
              // Lịch học đã nằm ở hàng bấm được phía trên.
              index === 0 && "max-sm:hidden",
            )}
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary sm:size-8">
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p
                className={cn(
                  "text-sm font-medium break-words",
                  muted && "font-normal text-muted-foreground",
                )}
                title={value}
              >
                {value}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
