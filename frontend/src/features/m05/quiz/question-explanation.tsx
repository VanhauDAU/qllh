"use client";

import { useState } from "react";
import {
  choiceQuestion,
  slotQuestion,
  type PublicQuiz,
  type QuizQuestion,
} from "@qllh/domain";
import { Textarea } from "@qllh/ui/components/textarea";
import { useQuizLabels } from "./labels";
import { quizChoices } from "./quiz-player";

type Explanation = NonNullable<QuizQuestion["explanation"]>;
type PublicQuestion = PublicQuiz["questions"][number];
type Targets = Array<{ target: string; answer?: string; label: string }>;

function targets(
  question: PublicQuestion,
  key: QuizQuestion["key"],
  t: ReturnType<typeof useQuizLabels>,
): Targets {
  if (choiceQuestion(question.kind)) {
    return quizChoices(question, t).map(({ id, text }, index) => ({
      target: id,
      label:
        question.kind === "TRUE_FALSE"
          ? text
          : `${String.fromCharCode(65 + index)}. ${text}`,
    }));
  }
  if (slotQuestion(question.kind)) {
    return question.slots.flatMap((slot, index) =>
      [
        ...new Set(
          key?.accepted[slot.id]?.map((word) => word.trim()).filter(Boolean),
        ),
      ].map((answer) => ({
        target: slot.id,
        answer,
        label: `${t.slots} ${index + 1} · ${answer}`,
      })),
    );
  }
  return [
    ...new Set(key?.accepted.text?.map((word) => word.trim()).filter(Boolean)),
  ].map((answer) => ({ target: "text", answer, label: answer }));
}

function answerKey(target: { target: string; answer?: string }) {
  return JSON.stringify([target.target, target.answer ?? ""]);
}

export function ExplanationEditor({
  question,
  onChange,
}: {
  question: QuizQuestion;
  onChange: (explanation: Explanation | undefined) => void;
}) {
  const t = useQuizLabels();
  const explanation = question.explanation ?? { text: "", answers: [] };
  const available = targets(question, question.key, t);
  const [selected, setSelected] = useState("");
  const current =
    available.find((item) => answerKey(item) === selected) ?? available[0];
  const currentId = current ? answerKey(current) : "";
  const perAnswer = new Map(
    explanation.answers.map((item) => [answerKey(item), item.text]),
  );
  function save(next: Explanation) {
    onChange(next.text || next.answers.length ? next : undefined);
  }

  return (
    <details className="rounded-lg border bg-muted/20 px-3 py-2">
      <summary className="cursor-pointer text-sm font-medium">
        {t.explanation}{" "}
        <span className="font-normal text-muted-foreground">{t.optional}</span>
      </summary>
      <div className="grid gap-3 pt-3">
        <label className="grid gap-1.5 text-sm">
          {t.explanationQuestion}
          <Textarea
            rows={2}
            maxLength={2000}
            value={explanation.text}
            onChange={(event) =>
              save({ ...explanation, text: event.target.value })
            }
          />
        </label>
        {available.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              {t.explanationAnswers}
            </summary>
            {current && (
              <div className="grid min-w-0 gap-2 pt-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                <label className="grid min-w-0 gap-1 text-sm">
                  {t.explanationAnswer}
                  <select
                    className="min-h-10 min-w-0 rounded-md border bg-background px-2 text-sm"
                    value={currentId}
                    onChange={(event) => setSelected(event.target.value)}
                  >
                    {available.map((item) => {
                      const id = answerKey(item);
                      return (
                        <option key={id} value={id}>
                          {item.label}
                          {perAnswer.get(id)?.trim() ? " ✓" : ""}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1 text-sm">
                  {t.explanationFor} {current.label}
                  <Textarea
                    rows={2}
                    maxLength={2000}
                    value={perAnswer.get(currentId) ?? ""}
                    onChange={(event) => {
                      const rest = explanation.answers.filter(
                        (item) => answerKey(item) !== currentId,
                      );
                      const text = event.target.value;
                      save({
                        ...explanation,
                        answers: text
                          ? [
                              ...rest,
                              {
                                target: current.target,
                                answer: current.answer,
                                text,
                              },
                            ]
                          : rest,
                      });
                    }}
                  />
                </label>
              </div>
            )}
          </details>
        )}
      </div>
    </details>
  );
}

export function QuestionExplanation({
  question,
  answerKey: key,
  explanation,
}: {
  question: PublicQuestion;
  answerKey: QuizQuestion["key"];
  explanation?: Explanation;
}) {
  const t = useQuizLabels();
  if (!explanation) return null;
  const labels = new Map(
    targets(question, key, t).map((item) => [answerKey(item), item.label]),
  );
  const answers = explanation.answers.filter(
    (item) => item.text.trim() && labels.has(answerKey(item)),
  );
  if (!explanation.text.trim() && !answers.length) return null;
  return (
    <div className="grid gap-2 rounded-md bg-background/75 p-2 text-sm">
      {explanation.text.trim() && (
        <p className="whitespace-pre-wrap wrap-anywhere">{explanation.text}</p>
      )}
      {answers.map((item) => {
        const id = answerKey(item);
        return (
          <div key={id} className="grid gap-0.5">
            <strong className="font-medium wrap-anywhere">
              {labels.get(id)}
            </strong>
            <p className="whitespace-pre-wrap wrap-anywhere">{item.text}</p>
          </div>
        );
      })}
    </div>
  );
}
