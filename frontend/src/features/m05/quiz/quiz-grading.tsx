"use client";

import {
  quizPublic,
  type Quiz,
  type QuizAnswers,
  type QuizMarks,
} from "@qllh/domain";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { QuizPlayer, formatQuizKey } from "./quiz-player";
import { useQuizLabels } from "./labels";

export function QuizGrading({
  quiz,
  answers,
  marks,
  automatic,
  correcting,
  onChange,
  resolveMedia,
}: {
  quiz: Quiz;
  answers: QuizAnswers;
  marks: QuizMarks;
  automatic: Record<string, number | null>;
  correcting: boolean;
  onChange?: (marks: QuizMarks) => void;
  resolveMedia?: (versionId: string) => string | undefined;
}) {
  const t = useQuizLabels();
  return (
    <div className="grid min-w-0 gap-4">
      <details className="grid rounded-md border p-2">
        <summary className="mb-2 cursor-pointer text-sm font-semibold">
          {t.yourAnswer}
        </summary>
        <QuizPlayer
          quiz={quizPublic(quiz)}
          answers={answers}
          resolveMedia={resolveMedia}
        />
      </details>
      {quiz.questions.map((q, index) => {
        const mark = marks[q.id];
        const automaticPoints = automatic[q.id];
        const solution = formatQuizKey(q, q.key, t);
        const change = (patch: Partial<QuizMarks[string]>) =>
          onChange?.({
            ...marks,
            [q.id]: {
              points: mark?.points ?? automaticPoints ?? 0,
              feedback: mark?.feedback ?? "",
              reason: mark?.reason ?? "",
              ...patch,
            },
          });
        return (
          <div key={q.id} className="grid min-w-0 gap-2 rounded-md border p-3">
            <h3 className="font-semibold wrap-anywhere">
              {index + 1}. {q.prompt}
            </h3>
            {solution && (
              <p className="text-sm wrap-anywhere">
                {t.solution} · {solution}
              </p>
            )}
            {automaticPoints == null && !mark && (
              <p className="text-sm text-muted-foreground">{t.manualPending}</p>
            )}
            {onChange ? (
              <>
                <label className="grid gap-1 text-sm">
                  {t.points} / {q.points / 100}
                  <Input
                    type="number"
                    min={0}
                    max={q.points / 100}
                    step={0.01}
                    value={mark ? mark.points / 100 : ""}
                    onChange={(e) => {
                      if (!e.target.value) {
                        const rest = { ...marks };
                        delete rest[q.id];
                        onChange(rest);
                      } else {
                        change({
                          points: Math.max(
                            0,
                            Math.min(
                              q.points,
                              Math.round(Number(e.target.value) * 100),
                            ),
                          ),
                        });
                      }
                    }}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  {t.feedback}
                  <Textarea
                    rows={2}
                    maxLength={10_000}
                    value={mark?.feedback ?? ""}
                    disabled={!mark && automaticPoints == null}
                    onChange={(e) => change({ feedback: e.target.value })}
                  />
                </label>
                {(correcting ||
                  (automaticPoints != null &&
                    mark &&
                    automaticPoints !== mark.points)) && (
                  <label className="grid gap-1 text-sm">
                    {t.reason}
                    <Input
                      value={mark?.reason ?? ""}
                      maxLength={2000}
                      onChange={(e) => change({ reason: e.target.value })}
                    />
                  </label>
                )}
              </>
            ) : (
              mark && (
                <>
                  <p className="text-sm">
                    {t.points} {mark.points / 100}/{q.points / 100}
                  </p>
                  {mark.feedback && (
                    <p className="text-sm whitespace-pre-wrap wrap-anywhere">
                      {mark.feedback}
                    </p>
                  )}
                </>
              )
            )}
          </div>
        );
      })}
    </div>
  );
}
