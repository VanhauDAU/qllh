"use client";

import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  CalendarDays,
  MoreHorizontal,
  Pause,
  Play,
  UserMinus,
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
import { MascotNotice } from "@/features/mascot";
import { AdmissionBadge } from "@/features/m02/admissions/admission-badge";
import { AttendanceMeter } from "../student-parts";
import { isCurrent, type Member, type MemberAction } from "./types";

/**
 * Tab "Lớp đang học" (có thao tác tạm nghỉ/quay lại/thôi học) hoặc "Lớp đã
 * học" (chỉ đọc). Cùng một kiểu thẻ để hai tab nhìn nhất quán.
 */
export function ClassesTab({
  members,
  past = false,
  onAction,
}: {
  members: Member[];
  past?: boolean;
  onAction: (member: Member, kind: MemberAction) => void;
}) {
  const t = useTranslations();
  const list = members.filter((m) => (past ? !isCurrent(m) : isCurrent(m)));
  if (!list.length)
    return (
      <MascotNotice
        variant="empty"
        density="compact"
        title={
          past ? t("m03StudentsNoPastClass") : t("m03StudentsNoCurrentClass")
        }
        description={
          past
            ? t("m03StudentsNoPastClassHint")
            : t("m03StudentsNoCurrentClassHint")
        }
      />
    );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {list.map((member) => (
        <MemberCard
          key={member.id}
          member={member}
          onAction={(kind) => onAction(member, kind)}
        />
      ))}
    </div>
  );
}

function MemberCard({
  member,
  onAction,
}: {
  member: Member;
  onAction: (kind: MemberAction) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const locale = useLocale();
  const day = (value: string) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeZone: member.timezone,
    });
  const current = isCurrent(member);
  return (
    <article
      className={cn(
        "grid content-start gap-4 rounded-2xl border bg-card p-5 shadow-xs",
        !current && "bg-muted/30",
      )}
    >
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <Link
            href={`/giaovien/lop-hoc/${member.classId}`}
            className="font-semibold break-words hover:text-primary hover:underline"
          >
            {member.className}
          </Link>
          <p className="font-mono text-xs text-muted-foreground">
            {member.classCode}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <AdmissionBadge kind="Membership" status={member.status} />
            {member.status === "PAUSED" ? (
              <span className="text-xs text-muted-foreground">
                {member.keepSeat
                  ? t("m03StudentsSeatKept")
                  : t("m03StudentsSeatReleased")}
                {member.expectedReturnAt
                  ? ` · ${t("m03StudentsReturnDate", { date: day(member.expectedReturnAt) })}`
                  : null}
              </span>
            ) : null}
          </div>
        </div>
        {current ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("m03StudentsActionsFor", {
                    name: member.className,
                  })}
                />
              }
            >
              <MoreHorizontal aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {member.status === "ACTIVE" ? (
                <DropdownMenuItem onClick={() => onAction("pause")}>
                  <Pause aria-hidden />
                  {t("m03StudentsPause")}
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem onClick={() => onAction("return")}>
                  <Play aria-hidden />
                  {t("m03StudentsReturn")}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onAction("withdraw")}
              >
                <UserMinus aria-hidden />
                {t("m03StudentsWithdraw")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">
            {t("m03StudentsInClass")}
          </dt>
          <dd className="flex items-center gap-1.5 font-medium">
            <CalendarDays
              aria-hidden
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            {member.endedAt
              ? `${day(member.joinedAt)} – ${day(member.endedAt)}`
              : t("m03StudentsSince", { date: day(member.joinedAt) })}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">
            {t("m03AttendanceRateShort")}
          </dt>
          <dd>
            <AttendanceMeter
              summary={member.attendance}
              locale={locale}
              compact
            />
          </dd>
        </div>
      </dl>
      {member.status === "PAUSED" ? (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => onAction("return")}
        >
          <Play aria-hidden />
          {t("m03StudentsReturn")}
        </Button>
      ) : null}
    </article>
  );
}
