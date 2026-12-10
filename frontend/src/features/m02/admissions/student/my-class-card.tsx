"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  Building2,
  CalendarDays,
  Clock,
  Hash,
  MapPin,
  Video,
} from "lucide-react";
import { cn } from "@qllh/ui/lib/utils";
import { DefaultClassCover } from "@/features/m02/classrooms/default-class-cover";
import { compactSchedule } from "@/features/m02/classrooms/schedule-fields";
import { accentFor } from "@/features/m02/classrooms/view-mode";
import { AdmissionBadge } from "../admission-badge";

/** Dữ liệu thẻ lớp của học viên (đã tuần tự hóa: ngày là chuỗi ISO, học phí là chữ). */
export type MyClassCardItem = {
  membershipId: string;
  classId: string;
  className: string;
  classCode: string;
  courseName: string;
  workspaceName: string;
  status: string;
  studentCode: string;
  mode: string;
  location: string | null;
  expectedStart: string | null;
  expectedEnd: string | null;
  plannedWeekdays: number[];
  plannedStartTime: string | null;
  plannedEndTime: string | null;
  plannedSessions: number | null;
  fee: string;
};

/** Lưới thẻ lớp: cùng bố cục với danh sách lớp dạng thẻ của giáo viên. */
export function MyClassGrid({
  rows,
  columns = 3,
}: {
  rows: MyClassCardItem[];
  /** Số thẻ tối đa một hàng; 2 khi lưới nằm trong cột hẹp (trang Tổng quan). */
  columns?: 2 | 3;
}) {
  return (
    <ul
      className={cn(
        "grid gap-4 sm:grid-cols-2",
        columns === 3 && "xl:grid-cols-3",
      )}
    >
      {rows.map((row) => (
        <MyClassCard key={row.membershipId} row={row} />
      ))}
    </ul>
  );
}

/**
 * Thẻ lớp của học viên — cùng khuôn với thẻ lớp bên giáo viên: ảnh bìa (chip
 * khóa học + trạng thái), tên + mã lớp, thông tin có biểu tượng, chân thẻ là
 * nơi học + học phí. Học viên không đọc được ảnh riêng của lớp (ảnh chỉ người
 * tải lên mới xin được URL), nên luôn dùng ảnh bìa mặc định.
 */
function MyClassCard({ row }: { row: MyClassCardItem }) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const schedule = compactSchedule(locale, row);
  const dates =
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
  return (
    <li className="group relative flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xs transition focus-within:ring-3 focus-within:ring-ring/50 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div
        className={cn(
          "relative h-32 overflow-hidden bg-linear-to-br p-3",
          accentFor(row.classId),
        )}
      >
        <DefaultClassCover
          sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:group-hover:scale-100"
        />
        <div className="relative z-10 flex items-start justify-between gap-2">
          <span className="inline-flex min-w-0 items-center gap-1 rounded-full bg-background/85 px-2 py-0.5 text-xs font-medium text-foreground shadow-xs ring-1 ring-foreground/5">
            <BookOpen aria-hidden className="size-3 shrink-0" />
            <span className="truncate">{row.courseName}</span>
          </span>
          <AdmissionBadge
            kind="Membership"
            status={row.status}
            className="shadow-xs"
          />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">
            <Link
              href={`/hocvien/lop-hoc/${encodeURIComponent(row.membershipId)}`}
              aria-label={t("m02ClassroomsOpenClass", { name: row.className })}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {row.className}
            </Link>
          </h3>
          <p className="font-mono text-xs text-muted-foreground">
            {row.classCode}
          </p>
        </div>
        <ul className="grid gap-1.5 text-sm text-muted-foreground">
          <li className="flex min-w-0 items-center gap-2">
            <Hash aria-hidden className="size-4 shrink-0" />
            <span className="truncate">
              {t("m02AdmissionsStudentCode")}:{" "}
              <span className="font-mono font-medium text-foreground">
                {row.studentCode}
              </span>
            </span>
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
          {schedule ? (
            <li className="flex min-w-0 items-center gap-2">
              <Clock aria-hidden className="size-4 shrink-0" />
              <span className="truncate font-medium text-foreground">
                {schedule}
              </span>
            </li>
          ) : null}
          <li className="flex min-w-0 items-center gap-2">
            <CalendarDays aria-hidden className="size-4 shrink-0" />
            <span className="truncate">
              {dates}
              {row.plannedSessions
                ? ` · ${t("m02ClassroomsSessionsCount", { count: row.plannedSessions })}`
                : ""}
            </span>
          </li>
        </ul>
        <div className="mt-auto flex items-center justify-between gap-2 border-t pt-3">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Building2 aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{row.workspaceName}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold tabular-nums">
            {row.fee}
          </span>
        </div>
      </div>
    </li>
  );
}
