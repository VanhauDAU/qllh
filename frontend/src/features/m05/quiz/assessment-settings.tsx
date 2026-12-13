"use client";
import { useState } from "react";

import type { Quiz, QuizReveal } from "@qllh/domain";
import { defaultQuizAssessment, legacyQuizReveal } from "@qllh/domain";
import { Input } from "@qllh/ui/components/input";
import { useQuizLabels } from "./labels";

export function AssessmentSettings({
  quiz,
  locked,
  onChange,
}: {
  quiz: Quiz;
  locked?: boolean;
  onChange: (quiz: Quiz) => void;
}) {
  const t = useQuizLabels();
  const settings = quiz.assessment ?? defaultQuizAssessment;
  const [initiallyOpen] = useState(Boolean(quiz.assessment));
  const change = (patch: Partial<typeof defaultQuizAssessment>) => {
    const next = { ...settings, ...patch };
    const configured =
      next.attempts !== null ||
      next.minutes !== null ||
      next.result !== "LAST" ||
      next.layout !== "ALL" ||
      next.shuffleQuestions ||
      next.shuffleOptions ||
      next.trackTabSwitches ||
      next.fullscreen;
    onChange({ ...quiz, assessment: configured ? next : undefined });
  };

  return (
    <details
      className="rounded-md border bg-muted/20 px-3 py-2"
      open={initiallyOpen || undefined}
    >
      <summary className="cursor-pointer text-sm font-medium">
        {t.assessment}
      </summary>
      <fieldset disabled={locked} className="mt-3 grid min-w-0 gap-3">
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-sm">
            {t.attemptLimit}
            <Input
              type="number"
              min={1}
              max={20}
              value={settings.attempts ?? ""}
              placeholder={t.defaultAttempts}
              onChange={(event) =>
                change({
                  attempts: event.target.value
                    ? Math.max(
                        1,
                        Math.min(20, Math.trunc(Number(event.target.value))),
                      )
                    : null,
                })
              }
            />
          </label>
          <label className="grid gap-1 text-sm">
            {t.timeLimit}
            <Input
              type="number"
              min={1}
              max={480}
              value={settings.minutes ?? ""}
              placeholder={t.noTimer}
              onChange={(event) =>
                change({
                  minutes: event.target.value
                    ? Math.max(
                        1,
                        Math.min(480, Math.trunc(Number(event.target.value))),
                      )
                    : null,
                })
              }
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            {t.officialPolicy}
            <select
              className="min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm"
              value={settings.result}
              onChange={(event) =>
                change({ result: event.target.value as typeof settings.result })
              }
            >
              <option value="HIGHEST">{t.highest}</option>
              <option value="LAST">{t.latest}</option>
              <option value="FIRST">{t.first}</option>
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm">
            {t.presentation}
            <select
              className="min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm"
              value={settings.layout}
              onChange={(event) =>
                change({ layout: event.target.value as typeof settings.layout })
              }
            >
              <option value="ALL">{t.allOnPage}</option>
              <option value="ONE">{t.questionPerPage}</option>
            </select>
          </label>
        </div>
        <div className="grid gap-x-2 gap-y-1">
          {(
            [
              ["shuffleQuestions", t.shuffleQuestions],
              ["shuffleOptions", t.shuffleOptions],
              ["trackTabSwitches", t.trackTabs],
              ["fullscreen", t.fullscreen],
            ] as const
          ).map(([key, text]) => (
            <label
              key={key}
              className="flex min-h-9 items-center gap-2 text-sm"
            >
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-primary"
                checked={settings[key] ?? false}
                onChange={(event) => change({ [key]: event.target.checked })}
              />
              {text}
            </label>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{t.attemptDefaultHint}</p>
        {quiz.assessment && (
          <p className="text-xs text-muted-foreground">{t.assessmentHint}</p>
        )}
      </fieldset>
    </details>
  );
}

/** Khi nào học viên xem kết quả từng câu và đáp án/lời giải của lượt đã chấm. */
export function RevealSettings({
  quiz,
  onChange,
}: {
  quiz: Quiz;
  onChange: (quiz: Quiz) => void;
}) {
  const t = useQuizLabels();
  const reveal = quiz.reveal ?? legacyQuizReveal;
  const order = ["RETURNED", "FINISHED", "CLOSED", "NEVER"] as const;
  const change = (patch: Partial<QuizReveal>) => {
    const next = { ...reveal, ...patch };
    // Không cho hiện đáp án sớm hơn kết quả từng câu.
    if (order.indexOf(next.answers) < order.indexOf(next.marks))
      next.answers = next.marks;
    onChange({ ...quiz, reveal: next });
  };
  const when = {
    RETURNED: t.revealReturned,
    FINISHED: t.revealFinished,
    CLOSED: t.revealClosed,
    NEVER: t.revealNever,
  };
  const select =
    "min-h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm";
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{t.revealTitle}</legend>
      <label className="grid min-w-0 gap-1 text-sm">
        {t.revealMarks}
        <select
          className={select}
          value={reveal.marks}
          onChange={(event) =>
            change({ marks: event.target.value as QuizReveal["marks"] })
          }
        >
          {(["RETURNED", "FINISHED", "CLOSED"] as const).map((value) => (
            <option key={value} value={value}>
              {when[value]}
            </option>
          ))}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">
        {t.revealAnswers}
        <select
          className={select}
          value={reveal.answers}
          onChange={(event) =>
            change({ answers: event.target.value as QuizReveal["answers"] })
          }
        >
          {order.map((value) => (
            <option
              key={value}
              value={value}
              disabled={order.indexOf(value) < order.indexOf(reveal.marks)}
            >
              {when[value]}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-muted-foreground">
        {reveal.answers === "RETURNED" && (quiz.assessment?.attempts ?? 1) > 1
          ? t.revealEarlyWarning
          : t.revealHint}
      </p>
    </fieldset>
  );
}
