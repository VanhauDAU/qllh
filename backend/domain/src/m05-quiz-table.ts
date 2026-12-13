import { z } from "zod";
import type { QuizQuestion } from "./m05-quiz";

export const quizTableLimits = { rows: 20, columns: 10, text: 300 } as const;

export const quizTableSchema = z.object({
  rowLabels: z
    .array(z.string().max(quizTableLimits.text))
    .min(1)
    .max(quizTableLimits.rows),
  columnLabels: z
    .array(z.string().max(quizTableLimits.text))
    .min(1)
    .max(quizTableLimits.columns),
  cells: z
    .array(
      z.object({
        row: z.number().int().min(1).max(quizTableLimits.rows),
        column: z.number().int().min(1).max(quizTableLimits.columns),
        text: z.string().max(quizTableLimits.text),
      }),
    )
    .max(quizTableLimits.rows * quizTableLimits.columns),
});

export type QuizTable = z.infer<typeof quizTableSchema>;
type TableQuestion = Pick<QuizQuestion, "table" | "slots">;

export function quizTableFor(question: TableQuestion): QuizTable {
  if (question.table) return question.table;
  const rows = Math.max(1, ...question.slots.map(({ row }) => row));
  const columns = Math.max(1, ...question.slots.map(({ column }) => column));
  return {
    rowLabels: Array<string>(rows).fill(""),
    columnLabels: Array<string>(columns).fill(""),
    cells: [],
  };
}

export function quizTableProblems(question: TableQuestion) {
  const table = quizTableFor(question);
  const positions = new Set<string>();
  return [...question.slots, ...table.cells].filter(({ row, column }) => {
    const coordinate = `${row}:${column}`;
    const bad =
      row > table.rowLabels.length ||
      column > table.columnLabels.length ||
      positions.has(coordinate);
    positions.add(coordinate);
    return bad;
  });
}
