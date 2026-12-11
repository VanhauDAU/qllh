"use client";
import { useTranslations } from "next-intl";
import {
  ClipboardList,
  Clock,
  ListChecks,
  NotebookText,
  PackageOpen,
  Target,
} from "lucide-react";
import { lessonPlanMinutes } from "@qllh/domain/client";
import { cn } from "@qllh/ui/lib/utils";
import type { MemberPlan } from "./types";

export const card = "rounded-xl border bg-card shadow-xs";

/**
 * Giáo án chỉ đọc (cổng học viên). Văn bản thường, giữ xuống dòng; không có
 * ghi chú riêng của giáo viên (Q06). Phần trống thì ẩn.
 */
export function PlanView({ plan }: { plan: MemberPlan }) {
  const t = useTranslations();
  const steps = plan.steps.filter((step) => step.title || step.note);
  const minutes = lessonPlanMinutes(steps);
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="grid min-w-0 content-start gap-4">
        {plan.objectives.trim() ? (
          <TextSection icon={Target} title={t("m04ProgramObjectives")}>
            {plan.objectives}
          </TextSection>
        ) : null}
        {steps.length ? (
          <section className={cn(card, "p-4")}>
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <ListChecks
                aria-hidden
                className="size-4 text-muted-foreground"
              />
              {t("m04ProgramSteps")}
              {minutes ? (
                <span className="ml-auto inline-flex items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums">
                  <Clock aria-hidden className="size-3.5" />
                  {t("m04ProgramMinutesTotal", { count: minutes })}
                </span>
              ) : null}
            </h3>
            <ol className="grid gap-2">
              {steps.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span
                    aria-hidden
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
                      <span className="break-words">{step.title}</span>
                      {step.minutes ? (
                        <span className="text-xs font-normal text-muted-foreground tabular-nums">
                          {t("m04ProgramMinutes", { count: step.minutes })}
                        </span>
                      ) : null}
                    </p>
                    {step.note ? (
                      <p className="mt-0.5 text-sm break-words whitespace-pre-line text-muted-foreground">
                        {step.note}
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {plan.content.trim() ? (
          <TextSection icon={NotebookText} title={t("m04ProgramContent")}>
            {plan.content}
          </TextSection>
        ) : null}
      </div>
      <div className="grid min-w-0 content-start gap-4">
        {plan.preparation.trim() ? (
          <TextSection icon={PackageOpen} title={t("m04ProgramPreparation")}>
            {plan.preparation}
          </TextSection>
        ) : null}
        {plan.studentNotes.trim() ? (
          <TextSection
            icon={ClipboardList}
            title={t("m04ProgramStudentNotes")}
            tone="primary"
          >
            {plan.studentNotes}
          </TextSection>
        ) : null}
      </div>
    </div>
  );
}

function TextSection({
  icon: Icon,
  title,
  tone,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  tone?: "primary";
  children: string;
}) {
  return (
    <section
      className={cn(
        card,
        "p-4",
        tone === "primary" && "border-primary/25 bg-primary/5",
      )}
    >
      <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Icon aria-hidden className="size-4 text-muted-foreground" />
        {title}
      </h3>
      <p className="text-sm break-words whitespace-pre-line">{children}</p>
    </section>
  );
}
