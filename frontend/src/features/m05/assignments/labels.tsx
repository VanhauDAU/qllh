"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  BookOpen,
  Ear,
  Languages,
  Layers,
  Mic,
  PenLine,
  Shapes,
  SpellCheck,
  type LucideIcon,
} from "lucide-react";
import type { AssignmentKind, GradeMode, SubmissionForm } from "@qllh/domain";
import type { AssignmentStage } from "@qllh/domain/client";
import { Badge } from "@qllh/ui/components/badge";
import { cn } from "@qllh/ui/lib/utils";
import { formatDateTime } from "@/lib/format";

export const KIND_ICON: Record<AssignmentKind, LucideIcon> = {
  VOCABULARY: Languages,
  GRAMMAR: SpellCheck,
  LISTENING: Ear,
  SPEAKING: Mic,
  READING: BookOpen,
  WRITING: PenLine,
  MIXED: Layers,
  OTHER: Shapes,
};

const STAGE_TONE: Record<AssignmentStage, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  SCHEDULED:
    "bg-amber-100 text-amber-900 dark:bg-amber-400/15 dark:text-amber-200",
  OPEN: "bg-emerald-100 text-emerald-900 dark:bg-emerald-400/15 dark:text-emerald-200",
  CLOSED: "bg-sky-100 text-sky-900 dark:bg-sky-400/15 dark:text-sky-200",
  WITHDRAWN: "bg-destructive/10 text-destructive",
};

export function StageBadge({ stage }: { stage: AssignmentStage }) {
  const t = useTranslations();
  return (
    <Badge
      variant="secondary"
      className={cn(
        "gap-1.5 border-transparent font-medium",
        STAGE_TONE[stage],
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t(`m05AssignmentsStage_${stage}`)}
    </Badge>
  );
}

/** Chữ dùng chung về hạn, hình thức, cách chấm, đối tượng. */
export function useAssignmentText() {
  const t = useTranslations();
  const locale = useLocale();
  const format = useFormatter();
  return {
    kind: (kind: AssignmentKind) => t(`m05Kind_${kind}`),
    /** "23:59, 15 thg 12, 2026" theo múi giờ của lớp; không hạn thì nói rõ. */
    due: (dueAt: string | null, timeZone: string) =>
      dueAt ? formatDateTime(dueAt, locale, timeZone) : t("m05NoDue"),
    /** "còn 2 ngày" / "đã hết hạn"; null khi không có hạn. */
    remaining: (dueAt: string | null, now: string | Date) => {
      if (!dueAt) return null;
      const past = Date.parse(dueAt) <= new Date(now).getTime();
      return {
        past,
        soon: !past && Date.parse(dueAt) - new Date(now).getTime() < 86_400_000,
        text: past
          ? t("m05AssignmentsDuePast")
          : t("m05AssignmentsDueIn", {
              time: format.relativeTime(new Date(dueAt), {
                now: new Date(now),
              }),
            }),
      };
    },
    forms: (forms: readonly SubmissionForm[]) =>
      forms.length
        ? forms.map((form) => t(`m05Form_${form}`)).join(", ")
        : t("m05AssignmentsNotChosen"),
    grade: (mode: GradeMode, maxScore: number | null) =>
      mode === "NUMERIC" && maxScore !== null
        ? t("m05AssignmentsGradeOutOf", { max: maxScore })
        : t(`m05GradeMode_${mode}`),
    audience: (
      scope: "CLASS" | "INDIVIDUAL",
      students: number,
      stage: AssignmentStage,
    ) =>
      scope === "CLASS" && (stage === "DRAFT" || stage === "SCHEDULED")
        ? t("m05AssignmentsWholeClass")
        : scope === "CLASS"
          ? t("m05AssignmentsWholeClassCount", { count: students })
          : t("m05AssignmentsStudentsCount", { count: students }),
  };
}

export const card =
  "rounded-xl border bg-card text-card-foreground shadow-xs min-w-0";
