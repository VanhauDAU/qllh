"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  ClipboardCheck,
  Copy,
  Inbox,
  Mail,
  MoreHorizontal,
  NotebookPen,
  School,
  Tags,
} from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@qllh/ui/components/dropdown-menu";
import { toast } from "@qllh/ui/components/sonner";
import { cn } from "@qllh/ui/lib/utils";
import { QueryLink } from "@/features/portals/shared/query-link";
import { percentText, StudentAvatar } from "../student-parts";
import { isCurrent, tabHref, type Student, type StudentTab } from "./types";

/** Trạng thái chung của học viên, suy từ các lớp (không phải một cột DB). */
function overallStatus(student: Student) {
  if (student.memberships.some((m) => m.status === "ACTIVE"))
    return "ACTIVE" as const;
  if (student.memberships.some((m) => m.status === "PAUSED"))
    return "PAUSED" as const;
  return student.memberships.length ? ("LEFT" as const) : ("NONE" as const);
}

const STATUS_STYLE = {
  ACTIVE: "bg-primary/12 text-primary",
  PAUSED: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  LEFT: "bg-muted text-muted-foreground",
  NONE: "bg-muted text-muted-foreground",
} as const;

/**
 * Đầu trang chi tiết học viên theo mẫu chi tiết lớp: danh tính + trạng thái,
 * một nút chính (Viết ghi chú), thao tác phụ trong "⋯", dải thông tin nhanh
 * mà mỗi ô dẫn tới tab chi tiết tương ứng.
 */
export function StudentHero({
  student,
  onEditTags,
}: {
  student: Student;
  onEditTags: () => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const status = overallStatus(student);
  const current = student.memberships.filter(isCurrent);
  const rate = student.attendance?.rate ?? null;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(student.code);
      toast.success(t("m03StudentsCodeCopied"));
    } catch {
      toast.error(t("m03StudentsCopyFailed"));
    }
  }

  const facts: {
    key: string;
    icon: typeof School;
    label: string;
    value: string;
    tab: StudentTab;
    tone?: "warning" | "muted";
  }[] = [
    {
      key: "classes",
      icon: School,
      label: t("m03StudentsCurrentClasses"),
      value: current.length
        ? current.map((m) => m.className).join(", ")
        : t("m03StudentsNoClass"),
      tab: "lop-hoc",
      tone: current.length ? undefined : "muted",
    },
    {
      key: "attendance",
      icon: ClipboardCheck,
      label: t("m03AttendanceRateShort"),
      value:
        rate === null
          ? t("m03StudentsNoAttendance")
          : t("m03StudentsAttendanceValue", {
              rate: percentText(locale, rate),
              count: student.attendance!.recorded,
            }),
      tab: "diem-danh",
      tone: student.attendance?.warning
        ? "warning"
        : rate === null
          ? "muted"
          : undefined,
    },
    {
      key: "requests",
      icon: Inbox,
      label: t("m03StudentsPendingRequests"),
      value: student.requests.length
        ? t("m03StudentsRequestsWaiting", { count: student.requests.length })
        : t("m03StudentsNoPendingRequests"),
      tab: "tong-quan",
      tone: student.requests.length ? "warning" : "muted",
    },
    {
      key: "joined",
      icon: CalendarDays,
      label: t("m03StudentsJoinedWorkspace"),
      value: format.dateTime(new Date(student.joinedAt), {
        dateStyle: "medium",
      }),
      tab: "thay-doi",
    },
  ];

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs">
      <div className="flex flex-col gap-4 border-b bg-linear-to-br from-primary/12 via-primary/5 to-transparent p-5 sm:flex-row sm:items-start sm:p-6">
        <StudentAvatar name={student.name} size="lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words">
              {student.name}
              {student.chineseName ? (
                <span className="ml-2 text-lg font-normal text-muted-foreground">
                  {student.chineseName}
                </span>
              ) : null}
            </h1>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                STATUS_STYLE[status],
              )}
            >
              {t(`m03StudentsOverall_${status}`)}
            </span>
          </div>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="font-mono">{student.code}</span>
            {student.email ? (
              <a
                href={`mailto:${student.email}`}
                className="inline-flex min-w-0 items-center gap-1.5 break-all hover:text-foreground hover:underline"
              >
                <Mail aria-hidden className="size-3.5 shrink-0" />
                {student.email}
              </a>
            ) : null}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {student.tags.map((tag) => (
              <Badge
                key={tag.id}
                variant="outline"
                className="bg-background font-normal"
              >
                {tag.label}
              </Badge>
            ))}
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs text-muted-foreground"
              onClick={onEditTags}
            >
              <Tags aria-hidden />
              {student.tags.length
                ? t("m03StudentsEditTags")
                : t("m03StudentsAddTags")}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <QueryLink
            href={tabHref("ghi-chu")}
            className={cn(
              buttonVariants(),
              "min-h-11 hover:bg-[var(--primary-hover)]",
            )}
          >
            <NotebookPen aria-hidden />
            {t("m03StudentsWriteNote")}
          </QueryLink>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11 bg-background"
                  aria-label={t("m03StudentsMoreActions", {
                    name: student.name,
                  })}
                />
              }
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={onEditTags}>
                <Tags aria-hidden />
                {t("m03StudentsEditTags")}
              </DropdownMenuItem>
              {student.email ? (
                <DropdownMenuItem
                  render={<a href={`mailto:${student.email}`} />}
                >
                  <Mail aria-hidden />
                  {t("m03StudentsSendEmail")}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={() => void copyCode()}>
                <Copy aria-hidden />
                {t("m03StudentsCopyCode")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-1 p-2 sm:p-3 xl:grid-cols-4">
        {facts.map(({ key, icon: Icon, label, value, tab, tone }) => (
          <li key={key} className="min-w-0">
            <QueryLink
              href={tabHref(tab)}
              className="flex min-w-0 items-center gap-2.5 rounded-xl p-2 hover:bg-muted/60"
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary",
                  tone === "warning" &&
                    "bg-amber-500/15 text-amber-700 dark:text-amber-300",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs text-muted-foreground">
                  {label}
                </span>
                <span
                  className={cn(
                    "block truncate text-sm font-medium",
                    tone === "muted" && "font-normal text-muted-foreground",
                    tone === "warning" && "text-amber-800 dark:text-amber-300",
                  )}
                  title={value}
                >
                  {value}
                </span>
              </span>
            </QueryLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
