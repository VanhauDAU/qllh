"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  BookOpen,
  CalendarDays,
  CheckCircle2,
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
import { urlHost } from "../form-logic";
import { compactSchedule } from "../schedule-fields";
import { MediaImage } from "@/features/portals/shared/media-image";
import { DefaultClassCover } from "../default-class-cover";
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
      value:
        detail.baseFee === "0"
          ? t("m02ClassroomsFree")
          : format.number(Number(detail.baseFee), {
              style: "currency",
              currency: "VND",
              maximumFractionDigits: 0,
            }),
    },
  ];

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-col gap-4 border-b bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-5 sm:flex-row sm:items-start sm:p-6">
        {detail.imageAssetId ? (
          <MediaImage
            assetId={detail.imageAssetId}
            alt={t("m02ClassroomsImageAlt", { name: detail.name })}
            className="size-20 shrink-0 rounded-xl shadow-xs ring-1 ring-foreground/10 sm:size-24"
            fallback={
              <DefaultClassCover
                sizes="96px"
                className="object-cover object-right"
              />
            }
          />
        ) : (
          <span className="relative size-20 shrink-0 overflow-hidden rounded-xl shadow-xs ring-1 ring-foreground/10 sm:size-24">
            <DefaultClassCover
              sizes="96px"
              className="object-cover object-right"
            />
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <Link
            href={`/giaovien/khoa-hoc/${encodeURIComponent(detail.course.id)}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-background/80 px-2.5 py-0.5 text-xs font-medium text-foreground/80 ring-1 ring-foreground/5 hover:text-foreground"
          >
            <BookOpen aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{detail.course.name}</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight break-words text-foreground">
              {detail.name}
            </h1>
            <StatusBadge status={detail.status} />
          </div>
          <p className="font-mono text-sm text-muted-foreground">
            {detail.code}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {primary && PrimaryIcon && (
            <Button onClick={() => onAction(primary.action)}>
              <PrimaryIcon aria-hidden />
              {t(ACTION_LABEL[primary.action])}
            </Button>
          )}
          {detail.status === "ACTIVE" && detail.meetingUrl && (
            <a
              href={detail.meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-background px-2.5 text-sm font-medium hover:bg-muted"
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
                  className="bg-background"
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
      <dl className="grid gap-x-6 gap-y-4 p-5 sm:grid-cols-2 sm:p-6 xl:flex xl:flex-wrap xl:gap-x-8">
        {facts.map(({ icon: Icon, label, value, muted }) => (
          <div key={label} className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd
                className={cn(
                  "text-sm font-medium break-words",
                  muted && "font-normal text-muted-foreground",
                )}
                title={value}
              >
                {value}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}
