"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowRight, Undo2 } from "lucide-react";
import { Badge } from "@qllh/ui/components/badge";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { MascotNotice } from "@/features/mascot";
import { studentStatusLabel } from "../status-label";
import type { Member } from "./types";

const DOT: Record<string, string> = {
  ACTIVE: "bg-primary",
  PAUSED: "bg-amber-500",
  WITHDRAWN: "bg-rose-500",
  COMPLETED: "bg-emerald-500",
  TRANSFERRED: "bg-sky-500",
};

/**
 * Lịch sử thay đổi trạng thái (chỉ ghi thêm): dòng thời gian mới nhất trước,
 * lọc theo lớp khi học viên học nhiều lớp; bản đã hủy bỏ làm mờ và gạch.
 */
export function ChangesTab({
  memberships,
  onCorrect,
}: {
  memberships: Member[];
  onCorrect: (member: Member, change: Member["changes"][number]) => void;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const [classId, setClassId] = useState("");
  const classes = [
    ...new Map(memberships.map((m) => [m.classId, m.className])).entries(),
  ];
  const rows = memberships
    .filter((m) => !classId || m.classId === classId)
    .flatMap((member) => member.changes.map((change) => ({ member, change })))
    .sort((a, b) => b.change.effectiveAt.localeCompare(a.change.effectiveAt));
  const status = (value: string) => studentStatusLabel(t, value);

  return (
    <div className="grid gap-4">
      {classes.length > 1 ? (
        <div
          role="group"
          aria-label={t("m03StudentsClass")}
          className="flex flex-wrap gap-2"
        >
          {[["", t("m03StudentsAllClasses")] as const, ...classes].map(
            ([id, label]) => (
              <button
                key={id || "all"}
                type="button"
                aria-pressed={classId === id}
                onClick={() => setClassId(id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-sm transition-colors",
                  classId === id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card hover:bg-muted",
                )}
              >
                {label}
              </button>
            ),
          )}
        </div>
      ) : null}
      {rows.length ? (
        <ol className="rounded-2xl border bg-card p-2 shadow-xs sm:p-3">
          {rows.map(({ member, change }, index) => (
            <li
              key={change.id}
              className={cn(
                "relative flex gap-4 rounded-xl px-3 py-3 hover:bg-muted/40",
                change.voidedAt && "opacity-60",
              )}
            >
              {/* Trục thời gian: chấm theo trạng thái mới, đường nối tới mục sau. */}
              <span aria-hidden className="relative flex w-3 justify-center">
                <span
                  className={cn(
                    "mt-1.5 size-3 rounded-full ring-4 ring-card",
                    DOT[change.toStatus] ?? "bg-muted-foreground",
                  )}
                />
                {index < rows.length - 1 ? (
                  <span className="absolute top-5 -bottom-4 w-px bg-border" />
                ) : null}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    className={cn(
                      "flex flex-wrap items-center gap-x-2 gap-y-1 text-sm",
                      change.voidedAt && "line-through",
                    )}
                  >
                    {change.fromStatus ? (
                      <>
                        <span className="text-muted-foreground">
                          {status(change.fromStatus)}
                        </span>
                        <ArrowRight
                          aria-label="→"
                          className="size-3.5 text-muted-foreground"
                        />
                      </>
                    ) : null}
                    <span className="font-medium">
                      {status(change.toStatus)}
                    </span>
                    {change.voidedAt ? (
                      <Badge
                        variant="outline"
                        className="font-normal no-underline"
                      >
                        {t("m03StudentsVoided")}
                      </Badge>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    <time
                      dateTime={change.effectiveAt}
                      className="tabular-nums"
                    >
                      {format.dateTime(new Date(change.effectiveAt), {
                        dateStyle: "medium",
                        timeZone: member.timezone,
                      })}
                    </time>
                    {" · "}
                    {member.className}
                  </p>
                  {change.reason ? (
                    <p className="text-sm break-words text-foreground/80">
                      {change.reason}
                    </p>
                  ) : null}
                </div>
                {!change.voidedAt ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onCorrect(member, change)}
                  >
                    <Undo2 aria-hidden />
                    {t("m03StudentsCorrect")}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <MascotNotice
          variant="empty"
          density="compact"
          title={t("m03StudentsNoChanges")}
        />
      )}
    </div>
  );
}
