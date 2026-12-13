"use client";

import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { quizTableFor, quizTableLimits, type QuizQuestion } from "@qllh/domain";
import { Button } from "@qllh/ui/components/button";
import { Input } from "@qllh/ui/components/input";
import { Textarea } from "@qllh/ui/components/textarea";
import { cn } from "@qllh/ui/lib/utils";
import { useQuizLabels } from "./labels";
import { PointsField } from "./points-field";
import { QuizTableGrid } from "./table-grid";

type Selection =
  | { type: "row" | "column"; index: number }
  | { type: "cell"; row: number; column: number };
const maxBlanks = 40;

export function TableEditor({
  question,
  onChange,
}: {
  question: QuizQuestion;
  onChange: (question: QuizQuestion) => void;
}) {
  const t = useQuizLabels();
  const answerHint = useId();
  const table = quizTableFor(question);
  const [selected, setSelected] = useState<Selection | null>(null);
  const activeCell = selected?.type === "cell" ? selected : null;
  const matches = activeCell
    ? question.slots.filter(
        (slot) =>
          slot.row === activeCell.row && slot.column === activeCell.column,
      )
    : [];
  const activeSlot = matches[0];
  const key = question.key ?? {
    choices: [],
    accepted: {},
    caseSensitive: true,
  };
  const field = "grid min-w-0 gap-1.5 text-sm font-medium";
  const selector =
    "flex min-h-10 w-full min-w-0 items-center rounded-md px-2 py-1.5 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
  const givenCell = (r: number, c: number) =>
    table.cells.find((entry) => entry.row === r && entry.column === c)?.text ??
    "";

  function coordinate(r: number, c: number) {
    return `${table.rowLabels[r - 1] || `${t.row} ${r}`} · ${table.columnLabels[c - 1] || `${t.column} ${c}`}`;
  }

  function write(
    nextTable: typeof table,
    slots = question.slots,
    accepted = key.accepted,
  ) {
    const retained = new Set(slots.map(({ id }) => id));
    const explanation = question.explanation
      ? {
          ...question.explanation,
          answers: question.explanation.answers.filter(({ target }) =>
            retained.has(target),
          ),
        }
      : undefined;
    onChange({
      ...question,
      table: nextTable,
      slots,
      points: slots.reduce((total, slot) => total + slot.points, 0),
      key: {
        ...key,
        accepted: Object.fromEntries(
          Object.entries(accepted).filter(([id]) => retained.has(id)),
        ),
      },
      explanation,
    });
  }

  function size(axis: "row" | "column", add: boolean) {
    const property = axis === "row" ? "rowLabels" : "columnLabels";
    const labels = table[property];
    if (add) {
      write({ ...table, [property]: [...labels, ""] });
      setSelected({ type: axis, index: labels.length + 1 });
      return;
    }
    const last = labels.length;
    const occupied =
      labels[last - 1]?.trim() ||
      question.slots.some((slot) => slot[axis] === last) ||
      table.cells.some((cell) => cell[axis] === last && cell.text.trim());
    if (occupied && !window.confirm(t.tableRemoveConfirm)) return;
    write(
      {
        ...table,
        [property]: labels.slice(0, -1),
        cells: table.cells.filter((cell) => cell[axis] !== last),
      },
      question.slots.filter((slot) => slot[axis] !== last),
    );
    if (
      selected &&
      ((selected.type === axis && selected.index === last) ||
        (selected.type === "cell" && selected[axis] === last))
    )
      setSelected(null);
  }

  function setType(answer: boolean) {
    if (!activeCell || answer === Boolean(activeSlot)) return;
    const c = activeCell;
    const at = (entry: { row: number; column: number }) =>
      entry.row === c.row && entry.column === c.column;
    if (answer) {
      if (question.slots.length >= maxBlanks) return;
      if (
        givenCell(c.row, c.column).trim() &&
        !window.confirm(t.tableChangeConfirm)
      )
        return;
      write({ ...table, cells: table.cells.filter((entry) => !at(entry)) }, [
        ...question.slots,
        {
          id: crypto.randomUUID(),
          row: c.row,
          column: c.column,
          label: `${t.row} ${c.row} · ${t.column} ${c.column}`,
          points: 100,
        },
      ]);
    } else {
      if (
        matches.some(({ id }) =>
          key.accepted[id]?.some((value) => value.trim()),
        ) &&
        !window.confirm(t.tableChangeConfirm)
      )
        return;
      write(
        table,
        question.slots.filter((entry) => !at(entry)),
      );
    }
  }

  function header(axis: "row" | "column", index: number, label: string) {
    const editing = selected?.type === axis && selected.index === index;
    const fallback = `${t[axis]} ${index}`;
    return (
      <button
        type="button"
        aria-pressed={editing}
        aria-label={`${axis === "row" ? t.editRow : t.editColumn} ${index}${label ? ` · ${label}` : ""}`}
        className={cn(
          selector,
          "font-semibold",
          editing && "bg-primary/10 text-primary",
        )}
        onClick={() => setSelected({ type: axis, index })}
      >
        {label || fallback}
      </button>
    );
  }

  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-1.5">
        <h3 className="text-sm font-semibold">{t.tableTitle}</h3>
        <span className="text-xs tabular-nums text-muted-foreground">
          {question.slots.length} {t.slots.toLowerCase()} · {t.total}{" "}
          {question.points / 100}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">{t.tableHint}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {(["row", "column"] as const).map((axis) => {
          const count =
            axis === "row" ? table.rowLabels.length : table.columnLabels.length;
          const add = axis === "row" ? t.addRow : t.addColumn;
          const remove = axis === "row" ? t.removeRow : t.removeColumn;
          return (
            <div key={axis} className="flex items-center rounded-md border">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9"
                aria-label={remove}
                disabled={count <= 1}
                onClick={() => size(axis, false)}
              >
                <Minus aria-hidden />
              </Button>
              <span className="px-1 text-xs tabular-nums text-muted-foreground">
                {t[axis]} {count}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-9"
                aria-label={add}
                disabled={
                  count >=
                  (axis === "row"
                    ? quizTableLimits.rows
                    : quizTableLimits.columns)
                }
                onClick={() => size(axis, true)}
              >
                <Plus aria-hidden />
              </Button>
            </div>
          );
        })}
      </div>
      <QuizTableGrid
        table={table}
        caption={t.tableTitle}
        row={(r, text) => header("row", r, text)}
        column={(c, text) => header("column", c, text)}
        cell={(r, c) => {
          const slot = question.slots.find(
            (item) => item.row === r && item.column === c,
          );
          const text = givenCell(r, c);
          const answers = slot
            ? (key.accepted[slot.id] ?? []).filter((value) => value.trim())
            : [];
          const editing = activeCell?.row === r && activeCell.column === c;
          return (
            <button
              type="button"
              aria-pressed={editing}
              aria-label={`${t.tableCell} ${coordinate(r, c)}`}
              className={cn(
                selector,
                "min-h-12 flex-col items-start justify-center gap-0.5",
                slot && "border border-dashed border-primary/45 bg-primary/5",
                editing && "ring-2 ring-inset ring-ring",
              )}
              onClick={() => setSelected({ type: "cell", row: r, column: c })}
            >
              {slot ? (
                <>
                  <span className="text-xs font-semibold text-primary">
                    {t.tableAnswer}
                  </span>
                  <span className="max-w-full truncate text-xs text-muted-foreground">
                    {answers.length ? answers.join(" / ") : t.needsReview}
                  </span>
                </>
              ) : (
                <span
                  className={cn(
                    "max-w-full truncate",
                    !text && "text-muted-foreground",
                  )}
                >
                  {text || "—"}
                </span>
              )}
            </button>
          );
        }}
      />
      {selected ? (
        <div className="grid gap-2 rounded-lg border bg-muted/25 p-3">
          {selected.type !== "cell" ? (
            (() => {
              const property =
                selected.type === "row" ? "rowLabels" : "columnLabels";
              const title = selected.type === "row" ? t.editRow : t.editColumn;
              return (
                <label className={field}>
                  {title} {selected.index}
                  <Input
                    value={table[property][selected.index - 1] ?? ""}
                    maxLength={quizTableLimits.text}
                    onChange={(event) =>
                      write({
                        ...table,
                        [property]: table[property].map((value, index) =>
                          index === selected.index - 1
                            ? event.target.value
                            : value,
                        ),
                      })
                    }
                  />
                </label>
              );
            })()
          ) : (
            <>
              <h4 className="text-sm font-semibold">
                {t.tableCell} · {coordinate(selected.row, selected.column)}
              </h4>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={activeSlot ? "outline" : "secondary"}
                  aria-pressed={!activeSlot}
                  onClick={() => setType(false)}
                >
                  {t.tableGiven}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={activeSlot ? "secondary" : "outline"}
                  aria-pressed={Boolean(activeSlot)}
                  disabled={!activeSlot && question.slots.length >= maxBlanks}
                  onClick={() => setType(true)}
                >
                  {t.tableAnswer}
                </Button>
              </div>
              {matches.length > 1 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() => {
                    if (!window.confirm(t.tableRemoveConfirm)) return;
                    const duplicates = new Set(
                      matches.slice(1).map(({ id }) => id),
                    );
                    write(
                      table,
                      question.slots.filter(({ id }) => !duplicates.has(id)),
                    );
                  }}
                >
                  {t.slotPlacementFix}
                </Button>
              )}
              {activeSlot ? (
                <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem]">
                  <label className={field}>
                    {t.answerHeading}
                    <Textarea
                      aria-label={t.answerHeading}
                      aria-describedby={answerHint}
                      rows={2}
                      maxLength={20_000}
                      value={(key.accepted[activeSlot.id] ?? []).join("\n")}
                      onChange={(event) =>
                        write(table, question.slots, {
                          ...key.accepted,
                          [activeSlot.id]: event.target.value
                            .split("\n")
                            .slice(0, 20)
                            .map((answer) => answer.slice(0, 2000)),
                        })
                      }
                      onBlur={(event) => {
                        const answers = event.target.value
                          .split("\n")
                          .map((answer) => answer.trim())
                          .filter(Boolean);
                        if (answers.join("\n") !== event.target.value)
                          write(table, question.slots, {
                            ...key.accepted,
                            [activeSlot.id]: answers,
                          });
                      }}
                    />
                    <span
                      id={answerHint}
                      className="text-xs font-normal text-muted-foreground"
                    >
                      {t.alternativesHint}
                    </span>
                  </label>
                  <PointsField
                    value={activeSlot.points}
                    onChange={(points) =>
                      write(
                        table,
                        question.slots.map((slot) =>
                          slot.id === activeSlot.id
                            ? { ...slot, points }
                            : slot,
                        ),
                      )
                    }
                  />
                </div>
              ) : (
                <label className={field}>
                  {t.tableEntry}
                  <Input
                    maxLength={quizTableLimits.text}
                    value={givenCell(selected.row, selected.column)}
                    onChange={(event) => {
                      const { row, column } = selected;
                      const text = event.target.value;
                      const cells = table.cells.filter(
                        (entry) => entry.row !== row || entry.column !== column,
                      );
                      write({
                        ...table,
                        cells: text ? [...cells, { row, column, text }] : cells,
                      });
                    }}
                  />
                </label>
              )}
            </>
          )}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t.chooseCell}</p>
      )}
    </section>
  );
}
