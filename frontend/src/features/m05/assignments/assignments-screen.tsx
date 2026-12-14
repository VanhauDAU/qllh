"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Award, Plus, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import { PageHeader } from "@/features/portals/shared/page-header";
import { useLiveRouterRefresh } from "@/features/realtime/use-live-refresh";
import {
  assignmentEditorHref,
  assignmentHref,
  ASSIGNMENT_TRASH_PATH,
  GRADING_ENABLED,
  GRADING_PATH,
} from "../shared/links";
import { AssignmentsBrowser } from "./assignments-browser";
import { CreateAssignmentDialog } from "./create-dialog";
import type { AssignmentRowView } from "./types";

import { scheduleFailure } from "./schedule-feedback";

export type TodosView = {
  totals: { ungraded: number; gradeDrafts: number; disputes: number };
  assignments: number;
  items: AssignmentRowView[];
  publishFailed: { count: number; items: AssignmentRowView[] };
};

/** Menu Bài tập của giáo viên (thiết kế 12.1). */
export function AssignmentsScreen({ todos }: { todos: TodosView }) {
  const t = useTranslations();
  const [creating, setCreating] = useState(false);
  useLiveRouterRefresh(["assignments", "grading"]);
  const create = (
    <Button className="min-h-11" onClick={() => setCreating(true)}>
      <Plus aria-hidden />
      {t("m05AssignmentsCreate")}
    </Button>
  );
  return (
    <div>
      <PageHeader
        title={t("navAssignments")}
        description={t("m05AssignmentsDescription")}
        actions={
          <>
            <Link
              href={ASSIGNMENT_TRASH_PATH}
              className={buttonVariants({
                variant: "outline",
                className: "min-h-11",
              })}
            >
              <Trash2 aria-hidden />
              {t("m05AssignmentsTrash")}
            </Link>
            {create}
          </>
        }
      />
      <Todos todos={todos} />
      <AssignmentsBrowser emptyAction={create} />
      {creating ? (
        <CreateAssignmentDialog open onOpenChange={setCreating} />
      ) : null}
    </div>
  );
}

/** "Việc cần làm": hẹn đăng không thành, bài chờ chấm, kết quả chưa trả, đề nghị. */
function Todos({ todos }: { todos: TodosView }) {
  const t = useTranslations();
  const headingId = useId();
  const { totals, publishFailed } = todos;
  const links = [
    ...publishFailed.items.map((item) => ({
      item,
      href: assignmentEditorHref(item.id),
    })),
    ...todos.items.map((item) => ({
      item,
      href: assignmentHref(item.id, "bai-nop"),
    })),
  ];
  if (!links.length) return null;
  const parts = [
    publishFailed.count
      ? t("m05AssignmentsTodoPublishFailed", { count: publishFailed.count })
      : null,
    totals.disputes
      ? t("m05AssignmentsTodoDisputes", { count: totals.disputes })
      : null,
    totals.ungraded
      ? t("m05AssignmentsTodoUngraded", { count: totals.ungraded })
      : null,
    totals.gradeDrafts
      ? t("m05AssignmentsTodoDrafts", { count: totals.gradeDrafts })
      : null,
  ].filter(Boolean);
  return (
    <section
      aria-labelledby={headingId}
      className="mb-4 flex flex-col gap-3 rounded-xl border border-amber-300/70 bg-amber-50 p-4 sm:flex-row sm:items-center dark:border-amber-500/30 dark:bg-amber-500/10"
    >
      <span className="hidden size-10 shrink-0 place-items-center rounded-lg bg-amber-200/60 text-amber-900 sm:grid dark:bg-amber-400/15 dark:text-amber-200">
        <Award aria-hidden className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 id={headingId} className="font-semibold">
          {t("m05AssignmentsTodoTitle")}
        </h2>
        <p className="text-sm">{parts.join(" · ")}</p>
        <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {links.map(({ item, href }) => {
            const failure = item.publishFailureReasons.length
              ? scheduleFailure(item.publishFailureReasons)
              : null;
            return (
              <Link
                key={item.id}
                href={href}
                className="flex min-h-11 max-w-full flex-wrap items-center gap-x-1.5 break-words underline underline-offset-2"
              >
                <span>{item.title || item.code}</span>
                {failure ? (
                  <span>
                    · {t(failure.message)} {t(failure.action)}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </p>
      </div>
      {GRADING_ENABLED && todos.items.length ? (
        <Link
          href={GRADING_PATH}
          className={buttonVariants({
            variant: "outline",
            className: "min-h-11 bg-background",
          })}
        >
          {t("m05AssignmentsGradeNow")}
        </Link>
      ) : null}
    </section>
  );
}
