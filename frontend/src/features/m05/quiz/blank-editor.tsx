"use client";

import { useId, useRef } from "react";
import { Brackets, Eye } from "lucide-react";
import {
  applyBlankSource,
  blankSource,
  blankWordBankIncomplete,
  distributeBlankPoints,
  escapeBlankSelection,
  quizWordBank,
  type QuizQuestion,
} from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Textarea } from "@qllh/ui/components/textarea";
import { PointsField } from "./points-field";
import { useQuizLabels } from "./labels";

export function BlankEditor({
  q,
  onChange,
}: {
  q: QuizQuestion;
  onChange: (q: QuizQuestion) => void;
}) {
  const t = useQuizLabels();
  const hintId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const source = blankSource(q);
  const invalid = q.key?.blankDraft !== undefined;
  const hasEmpty = q.slots.some(
    ({ id }) => !q.key?.accepted[id]?.some((word) => word.trim()),
  );
  const bank = q.wordBank;
  const aliases = [
    ...new Set(
      q.slots.flatMap(({ id }) =>
        (q.key?.accepted[id] ?? [])
          .map((answer) => answer.trim())
          .filter(Boolean),
      ),
    ),
  ];

  function write(value: string) {
    if (value.length > 30_000) return;
    onChange({
      ...q,
      ...applyBlankSource(
        q,
        value,
        () => crypto.randomUUID(),
        (number) => `${t.slots} ${number}`,
      ),
    });
  }

  function insert() {
    const input = field.current;
    if (!input) return;
    const from = input.selectionStart;
    const to = input.selectionEnd;
    const selected = escapeBlankSelection(source.slice(from, to));
    write(`${source.slice(0, from)}[${selected}]${source.slice(to)}`);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(from + 1, from + 1 + selected.length);
    });
  }

  return (
    <div className="grid min-w-0 gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_4.75rem] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_7rem]">
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          {t.blankContent}
          <Textarea
            ref={field}
            value={source}
            rows={3}
            maxLength={30_000}
            placeholder={t.blankExample}
            aria-describedby={hintId}
            aria-invalid={invalid || undefined}
            className="min-h-24 resize-y bg-background text-base leading-relaxed"
            onChange={(event) => write(event.target.value)}
          />
        </label>
        <div className="max-w-28">
          <PointsField
            value={q.points}
            onChange={(points) =>
              onChange({
                ...q,
                points,
                slots: distributeBlankPoints(q.slots, points),
              })
            }
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-10"
          onMouseDown={(event) => event.preventDefault()}
          onClick={insert}
        >
          <Brackets aria-hidden />
          {t.markBlank}
        </Button>
        <p
          id={hintId}
          className="min-w-48 flex-1 text-xs text-muted-foreground"
        >
          {t.blankFormat}
        </p>
      </div>
      {invalid ? (
        <p role="status" className="text-sm text-destructive">
          {t.blankSyntax}
        </p>
      ) : (
        q.slots.length > 0 && (
          <div className="grid gap-2 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <h4 className="flex items-center gap-1.5 text-sm font-medium">
                <Eye className="size-4" aria-hidden />
                {t.blankPreview}
              </h4>
              <span className="text-xs text-muted-foreground">
                {t.blankCount} {q.slots.length}
              </span>
            </div>
            <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-loose">
              {q.prompt.split(/(\{\{\d+\}\})/u).map((part, index) => {
                const number = /^\{\{(\d+)\}\}$/u.exec(part)?.[1];
                return number ? (
                  <span
                    key={index}
                    className="mx-1 inline-block min-w-12 rounded border border-input bg-background px-2 text-center text-xs font-semibold text-primary"
                  >
                    {number}
                  </span>
                ) : (
                  part
                );
              })}
            </p>
            {hasEmpty && (
              <p className="text-xs text-muted-foreground">{t.blankSyntax}</p>
            )}
          </div>
        )
      )}
      {q.slots.length > 1 && (
        <details className="rounded-md border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">
            {t.blankPointsEach}
          </summary>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {q.slots.map((slot, index) => (
              <PointsField
                key={slot.id}
                value={slot.points}
                context={`${t.slots} ${index + 1}`}
                onChange={(points) => {
                  const slots = q.slots.map((item) =>
                    item.id === slot.id ? { ...item, points } : item,
                  );
                  onChange({
                    ...q,
                    slots,
                    points: slots.reduce((sum, item) => sum + item.points, 0),
                  });
                }}
              />
            ))}
          </div>
        </details>
      )}
      <details
        className="rounded-md border px-3 py-2"
        open={bank?.length ? true : undefined}
      >
        <summary className="cursor-pointer text-sm font-medium">
          {t.wordBank}{" "}
          <span className="text-xs font-normal text-muted-foreground">
            {t.optional}
          </span>
        </summary>
        <div className="mt-2 grid gap-2">
          <Textarea
            rows={3}
            maxLength={30_000}
            value={bank?.join("\n") ?? ""}
            aria-label={t.wordBank}
            onChange={(event) =>
              onChange({
                ...q,
                wordBank: event.target.value
                  .split("\n")
                  .slice(0, 80)
                  .map((word) => word.slice(0, 2000)),
              })
            }
            onBlur={() => {
              if (bank) onChange({ ...q, wordBank: quizWordBank(q) });
            }}
          />
          <p className="text-xs text-muted-foreground">{t.wordBankHint}</p>
          {blankWordBankIncomplete(q) && (
            <p className="text-sm text-destructive">{t.wordBankError}</p>
          )}
          {aliases.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() =>
                onChange({
                  ...q,
                  wordBank: [
                    ...new Set([...quizWordBank(q), ...aliases]),
                  ].slice(0, 80),
                })
              }
            >
              {t.wordBankAdd}
            </Button>
          )}
        </div>
      </details>
    </div>
  );
}
