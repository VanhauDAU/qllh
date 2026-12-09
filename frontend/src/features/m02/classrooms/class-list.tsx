"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock,
  GraduationCap,
  MapPin,
  Users,
  Video,
} from "lucide-react";
import { buttonVariants } from "@qllh/ui/components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@qllh/ui/components/table";
import { cn } from "@qllh/ui/lib/utils";
import { DataPanel } from "@/features/portals/shared/data-panel";
import { StatusBadge } from "@/features/portals/shared/status-badge";
import { MediaImage } from "@/features/portals/shared/media-image";
import { accentFor, type ViewMode } from "./view-mode";
import { compactSchedule } from "./schedule-fields";

export type ClassListItem = {
  id: string;
  code: string;
  name: string;
  status: string;
  capacity: number;
  mode: string;
  location: string | null;
  expectedStart: string | null;
  expectedEnd: string | null;
  baseFee: string;
  timezone?: string;
  plannedWeekdays?: number[];
  plannedStartTime?: string | null;
  plannedEndTime?: string | null;
  plannedSessions?: number | null;
  imageAssetId?: string | null;
  admissionStatus: "NOT_OPEN" | "OPEN" | "CLOSED";
  admissionOpensAt: string | null;
  admissionClosesAt: string | null;
  course: { id: string; code: string; name: string; status: string };
};
type Classroom = ClassListItem;

/** Danh sách lớp dạng thẻ hoặc bảng; dùng ở màn Lớp học và chi tiết khóa học. */
export function ClassCollection({
  rows,
  view,
  showCourse = true,
}: {
  rows: ClassListItem[];
  view: ViewMode;
  showCourse?: boolean;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const schedule = (row: Classroom) => compactSchedule(locale, row);
  const classHref = (row: Classroom) =>
    `/giaovien/lop-hoc/${encodeURIComponent(row.id)}`;
  const dates = (row: Classroom) =>
    row.expectedStart || row.expectedEnd
      ? [row.expectedStart, row.expectedEnd]
          .map((value) =>
            value
              ? format.dateTime(new Date(value), {
                  dateStyle: "medium",
                  timeZone: "UTC",
                })
              : "…",
          )
          .join(" – ")
      : t("m02ClassroomsNoDates");
  const fee = (row: Classroom) =>
    row.baseFee === "0"
      ? t("m02ClassroomsFree")
      : format.number(Number(row.baseFee), {
          style: "currency",
          currency: "VND",
          maximumFractionDigits: 0,
        });

  if (view === "grid")
    return (
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((row) => (
          <li
            key={row.id}
            className="group relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition focus-within:ring-3 focus-within:ring-ring/50 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <div
              className={cn(
                "relative overflow-hidden bg-linear-to-br p-3",
                row.imageAssetId ? "h-32" : showCourse ? "h-24" : "h-14",
                accentFor(row.course.id),
              )}
            >
              {row.imageAssetId ? (
                <MediaImage
                  assetId={row.imageAssetId}
                  alt={t("m02ClassroomsImageAlt", { name: row.name })}
                  className="absolute inset-0 bg-transparent"
                  imgClassName="transition-transform duration-300 group-hover:scale-105 motion-reduce:group-hover:scale-100"
                />
              ) : null}
              <div className="relative z-10 flex items-start justify-between gap-2">
                {showCourse ? (
                  <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-background/85 px-2 py-0.5 text-xs font-medium text-foreground shadow-xs ring-1 ring-foreground/5">
                    <BookOpen aria-hidden className="size-3 shrink-0" />
                    <span className="truncate">{row.course.name}</span>
                  </span>
                ) : (
                  <span />
                )}
                <StatusBadge status={row.status} />
              </div>
              {row.imageAssetId ? null : (
                <GraduationCap
                  aria-hidden
                  className="absolute -right-2 -bottom-4 size-20 opacity-20 transition-transform group-hover:-rotate-6 motion-reduce:transition-none"
                />
              )}
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold">
                  <Link
                    href={classHref(row)}
                    aria-label={t("m02ClassroomsOpenClass", {
                      name: row.name,
                    })}
                    className="outline-none after:absolute after:inset-0 after:content-['']"
                  >
                    {row.name}
                  </Link>
                </h2>
                <p className="font-mono text-xs text-muted-foreground">
                  {row.code}
                </p>
              </div>
              <ul className="grid gap-1.5 text-sm text-muted-foreground">
                <li className="flex items-center gap-2">
                  <Users aria-hidden className="size-4 shrink-0" />
                  {t("m02ClassroomsSeats", { count: row.capacity })}
                </li>
                <li className="flex min-w-0 items-center gap-2">
                  {row.mode === "ONLINE" ? (
                    <Video aria-hidden className="size-4 shrink-0" />
                  ) : (
                    <MapPin aria-hidden className="size-4 shrink-0" />
                  )}
                  <span className="truncate">
                    {row.mode === "ONLINE"
                      ? t("m02ClassroomsOnline")
                      : [t("m02ClassroomsInPerson"), row.location]
                          .filter(Boolean)
                          .join(" · ")}
                  </span>
                </li>
                {schedule(row) && (
                  <li className="flex min-w-0 items-center gap-2">
                    <Clock aria-hidden className="size-4 shrink-0" />
                    <span className="truncate font-medium text-foreground">
                      {schedule(row)}
                    </span>
                  </li>
                )}
                <li className="flex min-w-0 items-center gap-2">
                  <CalendarDays aria-hidden className="size-4 shrink-0" />
                  <span className="truncate">
                    {dates(row)}
                    {row.plannedSessions
                      ? ` · ${t("m02ClassroomsSessionsCount", { count: row.plannedSessions })}`
                      : ""}
                  </span>
                </li>
              </ul>
              <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
                <AdmissionState row={row} />
                <span className="text-sm font-semibold tabular-nums">
                  {fee(row)}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ul>
    );
  return (
    <DataPanel>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("m02ClassroomsClassName")}</TableHead>
            {showCourse && <TableHead>{t("m02ClassroomsCourse")}</TableHead>}
            <TableHead>{t("m02ClassroomsStatus")}</TableHead>
            <TableHead>{t("m02ClassroomsAdmission")}</TableHead>
            <TableHead className="text-right">
              {t("m02ClassroomsCapacity")}
            </TableHead>
            <TableHead>{t("m02ClassroomsStepSchedule")}</TableHead>
            <TableHead>{t("m02ClassroomsSortStart")}</TableHead>
            <TableHead className="text-right">
              {t("m02ClassroomsFee")}
            </TableHead>
            <TableHead className="w-10">
              <span className="sr-only">{t("m02ClassroomsActions")}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div className="flex items-center gap-3">
                  {row.imageAssetId ? (
                    <MediaImage
                      assetId={row.imageAssetId}
                      alt={t("m02ClassroomsImageAlt", { name: row.name })}
                      className="size-9 shrink-0 rounded-lg"
                    />
                  ) : (
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-lg bg-linear-to-br",
                        accentFor(row.course.id),
                      )}
                    >
                      <GraduationCap aria-hidden className="size-4" />
                    </span>
                  )}
                  <div className="min-w-0">
                    <Link
                      href={classHref(row)}
                      className="block truncate font-medium hover:underline"
                    >
                      {row.name}
                    </Link>
                    <p className="font-mono text-xs text-muted-foreground">
                      {row.code}
                    </p>
                  </div>
                </div>
              </TableCell>
              {showCourse && (
                <TableCell className="max-w-48 truncate text-muted-foreground">
                  {row.course.name}
                </TableCell>
              )}
              <TableCell>
                <StatusBadge status={row.status} />
              </TableCell>
              <TableCell>
                <AdmissionState row={row} />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {row.capacity}
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {schedule(row) ?? (
                  <span className="text-muted-foreground">—</span>
                )}
                {row.plannedSessions ? (
                  <span className="block text-xs text-muted-foreground">
                    {t("m02ClassroomsSessionsCount", {
                      count: row.plannedSessions,
                    })}
                  </span>
                ) : null}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {row.expectedStart
                  ? format.dateTime(new Date(row.expectedStart), {
                      dateStyle: "medium",
                      timeZone: "UTC",
                    })
                  : "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {fee(row)}
              </TableCell>
              <TableCell className="text-right">
                <Link
                  href={classHref(row)}
                  aria-label={t("m02ClassroomsOpenClass", {
                    name: row.name,
                  })}
                  className={buttonVariants({
                    variant: "ghost",
                    size: "icon-sm",
                  })}
                >
                  <ChevronRight aria-hidden />
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </DataPanel>
  );
}

/** Trạng thái tuyển sinh hiệu lực, tính theo giờ hiện tại như ở server. */
function AdmissionState({ row }: { row: Classroom }) {
  const t = useTranslations();
  const now = Date.now();
  const state =
    row.admissionStatus === "NOT_OPEN"
      ? "NOT_OPEN"
      : row.admissionStatus === "CLOSED" || row.status !== "ACTIVE"
        ? "CLOSED"
        : row.admissionClosesAt &&
            new Date(row.admissionClosesAt).getTime() <= now
          ? "CLOSED"
          : row.admissionOpensAt &&
              new Date(row.admissionOpensAt).getTime() > now
            ? "SCHEDULED"
            : "OPEN";
  const label = {
    NOT_OPEN: t("m02ClassroomsNotOpen"),
    SCHEDULED: t("m02ClassroomsScheduled"),
    OPEN: t("m02ClassroomsOpen"),
    CLOSED: t("m02ClassroomsClosed"),
  }[state];
  const dot = {
    NOT_OPEN: "bg-muted-foreground/50",
    SCHEDULED: "bg-amber-500",
    OPEN: "bg-emerald-500",
    CLOSED: "bg-muted-foreground",
  }[state];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
      <span
        aria-hidden
        className={cn(
          "size-2 rounded-full",
          dot,
          state === "OPEN" && "ring-3 ring-emerald-500/20",
        )}
      />
      <span>
        {t("m02ClassroomsAdmission")}:{" "}
        <span className="font-medium text-foreground">{label}</span>
      </span>
    </span>
  );
}
