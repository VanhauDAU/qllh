// @vitest-environment node
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  quizProblems,
  quizPublic,
  quizTemplates,
  scoreQuiz,
} from "@qllh/domain";
import {
  makeQuizWorkbook,
  parseQuizWorkbook,
} from "../../backend/services/src/m05/quiz/workbook";

const requireFromServices = createRequire(
  new URL("../../backend/services/package.json", import.meta.url),
);
const { Workbook } = requireFromServices(
  "exceljs",
) as typeof import("../../backend/services/node_modules/exceljs");

async function filled(
  template: (typeof quizTemplates)[number],
  locale: "vi" | "en" | "zh-CN" = "vi",
) {
  const book = new Workbook();
  const bytes = await makeQuizWorkbook(template, locale);
  await book.xlsx.load(Uint8Array.from(bytes).buffer);
  for (const table of ["Groups", "Questions", "Options", "Slots", "Answers"]) {
    const example = book.getWorksheet(`Example_${table}`)!;
    const target = book.getWorksheet(table)!;
    example.eachRow((row, index) => {
      if (index === 1) return;
      row.eachCell((cell, column) => {
        target.getRow(index).getCell(column).value = cell.value;
      });
    });
  }
  return book;
}

describe("M05 quiz workbook", () => {
  it.each(quizTemplates)(
    "round-trips complete example rows and instructions for %s",
    async (template) => {
      const book = await filled(template);
      expect(book.getWorksheet("Instructions")!.actualRowCount).toBeGreaterThan(
        12,
      );
      const imported = await parseQuizWorkbook(
        Buffer.from(await book.xlsx.writeBuffer()),
      );
      expect(imported.errors).toEqual([]);
      expect(imported.quiz?.questions.length).toBeGreaterThan(0);
      expect(quizProblems(imported.quiz!, 1000)).toEqual([]);
    },
  );

  it("keeps Vietnamese and Chinese answers, scores exact sets and allocates blank points", async () => {
    for (const locale of ["vi", "zh-CN"] as const) {
      const book = await filled("mixed", locale);
      const { quiz } = await parseQuizWorkbook(
        Buffer.from(await book.xlsx.writeBuffer()),
      );
      expect(quiz, locale).toBeDefined();
      const multiple = quiz!.questions.find((q) => q.kind === "MULTIPLE")!;
      const table = quiz!.questions.find((q) => q.kind === "TABLE")!;
      const short = quiz!.questions.find((q) => q.kind === "SHORT")!;
      const essay = quiz!.questions.find((q) => q.kind === "ESSAY")!;
      const scores = scoreQuiz(quiz!, {
        [multiple.id]: { choices: ["B", "A"] },
        [table.id]: { slots: { S1: "3", S2: "0" } },
        [short.id]: {
          text: `   ${short.key!.accepted.text![0]!.toUpperCase().normalize("NFD")}  `,
        },
        [essay.id]: { text: "..." },
      });
      expect(scores).toMatchObject({
        [multiple.id]: 100,
        [table.id]: 50,
        [short.id]: 100,
        [essay.id]: null,
      });
      expect(
        scoreQuiz(quiz!, { [multiple.id]: { choices: ["A", "B", "C"] } })[
          multiple.id
        ],
      ).toBe(0);
      expect(
        quizPublic(quiz!).questions.every(
          (question) => !Object.hasOwn(question, "key"),
        ),
      ).toBe(true);
    }
  });

  it("reports the row and column for invalid points and rejects formula cells", async () => {
    const book = await filled("true-false");
    const cell = book.getWorksheet("Questions")!.getCell("D2");
    cell.value = "1.234";
    const invalid = await parseQuizWorkbook(
      Buffer.from(await book.xlsx.writeBuffer()),
    );
    expect(invalid.quiz).toBeUndefined();
    expect(invalid.errors).toContainEqual({
      sheet: "Questions",
      row: 2,
      column: "points",
      code: "POINTS",
    });
    cell.value = { formula: "1+1", result: 2 };
    const formula = await parseQuizWorkbook(
      Buffer.from(await book.xlsx.writeBuffer()),
    );
    expect(formula).toMatchObject({ errors: [{ code: "PACKAGE" }] });
    expect(formula.quiz).toBeUndefined();
  });
});
