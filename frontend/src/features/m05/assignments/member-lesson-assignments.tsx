"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpenCheck, ChevronRight } from "lucide-react";
import type { MemberProgram } from "@/features/m04/program/types";
import {
  MEMBER_ASSIGNMENTS_ENABLED,
  memberAssignmentHref,
} from "../shared/links";
import { KIND_ICON, useAssignmentText } from "./labels";

type Item = MemberProgram["lessons"][number]["assignments"][number];

/** Học viên: bài tập của buổi, chỉ gồm bài mình được giao (Q03). */
export function MemberLessonAssignments({
  items,
  timeZone,
}: {
  items: Item[];
  timeZone: string;
}) {
  const t = useTranslations();
  const text = useAssignmentText();
  if (!items.length) return null;
  return (
    <section className="grid gap-3">
      <h3 className="flex items-center gap-2 text-base font-semibold">
        <BookOpenCheck aria-hidden className="size-4 text-muted-foreground" />
        {t("m05AssignmentsOfLesson")}
      </h3>
      <ul className="grid gap-2">
        {items.map((item) => {
          const Icon = KIND_ICON[item.kind];
          const row = (
            <>
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <Icon aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium break-words">
                  {item.title}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {text.due(item.dueAt, timeZone)} ·{" "}
                  {t(`m05SubmissionState_${item.label}`)}
                </span>
              </span>
            </>
          );
          const style =
            "flex min-h-14 items-center gap-3 rounded-xl border bg-card p-2";
          return (
            <li key={item.id}>
              {MEMBER_ASSIGNMENTS_ENABLED ? (
                <Link
                  href={memberAssignmentHref(item.id)}
                  className={`${style} outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50`}
                >
                  {row}
                  <ChevronRight
                    aria-hidden
                    className="mr-1 size-4 shrink-0 text-muted-foreground"
                  />
                </Link>
              ) : (
                <div className={style}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
