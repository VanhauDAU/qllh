"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Clock, PencilLine } from "lucide-react";
import { lessonPlanIsEmpty } from "@qllh/domain/client";
import { Button } from "@qllh/ui/components/button";
import { useLessonTime } from "@/features/m03/schedule/schedule-parts";
import { LessonPlanPanel } from "@/features/m04/program/lesson-plan-editor";
import type { LessonPlanData, Program } from "@/features/m04/program/types";
import { useApiQuery } from "@/lib/api-query";
import { timedPlanSteps } from "./teaching-logic";
import { SectionFailure, SectionLoading } from "./teaching-section-state";
import { TeachingSheet } from "./teaching-sheet";

export function PlanPanel({
  lessonId,
  classId,
  plan,
  error,
  readOnly,
  reload,
  onUnsynced,
}: {
  lessonId: string;
  classId: string;
  plan: LessonPlanData | undefined;
  error?: string;
  readOnly: boolean;
  reload: () => unknown;
  onUnsynced: (unsynced: boolean) => void;
}) {
  const t = useTranslations();
  const time = useLessonTime();
  const [open, setOpen] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const program = useApiQuery<Program>(
    `/api/m04/classes/${encodeURIComponent(classId)}/program`,
    { enabled: open },
  );
  const empty = !plan || lessonPlanIsEmpty(plan.plan);
  const details = plan
    ? (
        [
          { key: "m04ProgramContent", value: plan.plan.content },
          { key: "m04ProgramPreparation", value: plan.plan.preparation },
          { key: "m04ProgramStudentNotes", value: plan.plan.studentNotes },
          { key: "m04ProgramTeacherNote", value: plan.plan.teacherNote },
        ] as const
      ).filter(({ value }) => value.trim())
    : [];

  return (
    <section className="min-w-0 space-y-3" aria-labelledby="teach-plan-title">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <h2
          id="teach-plan-title"
          ref={heading}
          tabIndex={-1}
          className="text-base font-semibold"
        >
          {t("m04ProgramPlanHeading")}
        </h2>
        {plan?.writable && !readOnly ? (
          <Button
            variant="outline"
            className="min-h-11"
            ref={edit}
            onClick={() => setOpen(true)}
          >
            <PencilLine aria-hidden />
            {t(empty ? "m04ProgramWritePlan" : "teachEditPlan")}
          </Button>
        ) : null}
      </div>
      {error ? <SectionFailure code={error} retry={reload} /> : null}
      {!plan ? (
        !error ? (
          <SectionLoading rows={2} />
        ) : null
      ) : empty ? (
        <p className="text-sm text-muted-foreground">{t("m04ProgramNoPlan")}</p>
      ) : (
        <>
          {plan.plan.title.trim() ? (
            <h3 className="text-lg leading-tight font-semibold [overflow-wrap:anywhere]">
              {plan.plan.title}
            </h3>
          ) : null}
          {plan.plan.objectives.trim() ? (
            <div>
              <h3 className="mb-1 text-sm font-medium">
                {t("m04ProgramObjectives")}
              </h3>
              <p className="text-sm whitespace-pre-line [overflow-wrap:anywhere]">
                {plan.plan.objectives}
              </p>
            </div>
          ) : null}
          {plan.plan.steps.some(
            (step) => step.title.trim() || step.note.trim(),
          ) ? (
            <ol aria-label={t("m04ProgramSteps")} className="divide-y border-y">
              {timedPlanSteps(plan.plan.steps, plan.lesson.startsAt).map(
                (step) => (
                  <li key={step.index} className="grid min-w-0 gap-1 py-2">
                    {step.title.trim() ? (
                      <p className="text-sm font-medium [overflow-wrap:anywhere]">
                        {step.title}
                      </p>
                    ) : null}
                    {step.minutes ? (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                        <Clock aria-hidden className="size-3.5" />
                        {time.time(
                          new Date(step.start).toISOString(),
                          plan.lesson.timezone,
                        )}
                        –
                        {time.time(
                          new Date(step.end).toISOString(),
                          plan.lesson.timezone,
                        )}
                      </span>
                    ) : null}
                    {step.note.trim() ? (
                      <p className="text-sm whitespace-pre-line text-muted-foreground [overflow-wrap:anywhere]">
                        {step.note}
                      </p>
                    ) : null}
                  </li>
                ),
              )}
            </ol>
          ) : null}
          {details.length ? (
            <details className="border-b">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
                {t("teachPlanDetails")}
              </summary>
              <dl className="grid gap-3 pb-3">
                {details.map(({ key, value }) => (
                  <div key={key}>
                    <dt className="mb-1 text-sm font-medium">{t(key)}</dt>
                    <dd className="text-sm whitespace-pre-line [overflow-wrap:anywhere]">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
        </>
      )}
      <TeachingSheet
        open={open}
        onClose={() => setOpen(false)}
        title={t(empty ? "m04ProgramWritePlan" : "teachEditPlan")}
        finalFocus={() => edit.current ?? heading.current}
      >
        {open ? (
          <div className="space-y-3">
            {program.error ? (
              <SectionFailure
                code={program.error.code}
                retry={program.refetch}
              />
            ) : null}
            <LessonPlanPanel
              lessonId={lessonId}
              lessons={program.data?.lessons ?? []}
              onChanged={reload}
              readOnly={readOnly}
              embedded
              copyAvailable={Boolean(program.data)}
              onUnsynced={onUnsynced}
            />
          </div>
        ) : null}
      </TeachingSheet>
    </section>
  );
}
