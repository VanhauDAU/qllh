import type { ReactNode } from "react";
import type { QuizTable } from "@qllh/domain";

export function QuizTableGrid({
  table,
  caption,
  column,
  row,
  cell,
}: {
  table: QuizTable;
  caption: string;
  column: (number: number, label: string) => ReactNode;
  row: (number: number, label: string) => ReactNode;
  cell: (row: number, column: number) => ReactNode;
}) {
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="bg-muted/60 text-left">
            <td className="min-w-20 border-b border-r" />
            {table.columnLabels.map((label, index) => (
              <th
                key={index}
                scope="col"
                className="min-w-28 border-b border-r p-1 font-medium last:border-r-0"
              >
                {column(index + 1, label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rowLabels.map((label, rowIndex) => (
            <tr key={rowIndex} className="border-b last:border-b-0">
              <th
                scope="row"
                className="border-r bg-muted/35 p-1 text-left font-medium"
              >
                {row(rowIndex + 1, label)}
              </th>
              {table.columnLabels.map((_, columnIndex) => (
                <td
                  key={columnIndex}
                  className="border-r p-1 align-middle last:border-r-0"
                >
                  {cell(rowIndex + 1, columnIndex + 1)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
