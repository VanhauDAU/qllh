"use client";

import type { FC } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { List, Plus, Table2 } from "lucide-react";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import { QueryLink } from "@/features/portals/shared/query-link";
import { GradebookPanel } from "../grading/gradebook-panel";
import { GRADING_ENABLED } from "../shared/links";
import { AssignmentsBrowser } from "./assignments-browser";
import { useCreateAssignment } from "./create-dialog";

/**
 * Tab Bài tập của lớp (thiết kế 12.4): Danh sách bài của lớp, hoặc Bảng điểm
 * (`&xem=bang-diem`) khi phần chấm điểm đã bật.
 */
export const ClassAssignmentsTab: FC<{
  classId: string;
  readOnly: boolean;
}> = ({ classId, readOnly }) => {
  const t = useTranslations();
  const { create, pending } = useCreateAssignment();
  const params = useSearchParams();
  const grades = GRADING_ENABLED && params.get("xem") === "bang-diem";
  const button = readOnly ? null : (
    <Button
      className="min-h-11"
      disabled={pending}
      onClick={() => void create({ classId })}
    >
      <Plus aria-hidden />
      {t("m05AssignmentsCreate")}
    </Button>
  );
  const modes = [
    {
      on: !grades,
      href: "?tab=bai-tap",
      icon: List,
      label: t("m05AssignmentsModeList"),
    },
    {
      on: grades,
      href: "?tab=bai-tap&xem=bang-diem",
      icon: Table2,
      label: t("m05AssignmentsModeGrades"),
    },
  ];
  return (
    <div className="grid grid-cols-1 gap-4">
      {GRADING_ENABLED || button ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {GRADING_ENABLED ? (
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {modes.map(({ on, href, icon: Icon, label }) => (
                <QueryLink
                  key={href}
                  href={href}
                  replace
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    on
                      ? "bg-background font-medium shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon aria-hidden className="size-4" />
                  {label}
                </QueryLink>
              ))}
            </div>
          ) : (
            <span />
          )}
          {button}
        </div>
      ) : null}
      {grades ? (
        <GradebookPanel classId={classId} readOnly={readOnly} />
      ) : (
        <AssignmentsBrowser classId={classId} />
      )}
    </div>
  );
};
