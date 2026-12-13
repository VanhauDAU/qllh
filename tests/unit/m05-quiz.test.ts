// @vitest-environment node
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  quizProblems,
  quizSchema,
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
  for (const table of [
    "Groups",
    "Questions",
    "Options",
    "Slots",
    "Answers",
    "Explanations",
    "WordBank",
    "TableCells",
  ]) {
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

describe("inline blank authoring and mixed workbook", () => {
  it("turns bracket answers into separate scored blanks without leaking answers into the prompt", async () => {
    const { applyBlankSource, blankSource, scoreQuiz, quizPublic } =
      await import("@qllh/domain");
    const initial = { prompt: "", points: 101, slots: [], key: null };
    let id = 0;
    const next = (
      base: Parameters<typeof applyBlankSource>[0],
      text: string,
    ) => ({
      ...base,
      ...applyBlankSource(
        base,
        text,
        () => `b${++id}`,
        (number) => `Ô ${number}`,
      ),
    });
    const source = "Con [mèo|miu] đuổi con [chó].";
    const question = next(initial, source);
    expect(question.prompt).toBe("Con {{1}} đuổi con {{2}}.");
    expect(blankSource(question)).toBe(source);
    expect(question.slots.map(({ points }) => points)).toEqual([51, 50]);
    const updated = next(question, "[Hôm qua] " + source);
    expect(updated.slots.slice(1).map(({ id }) => id)).toEqual(
      question.slots.map(({ id }) => id),
    );
    const malformed = next(question, "Con [mèo");
    expect(blankSource(malformed)).toBe("Con [mèo");
    const exam = {
      returnMode: "TEACHER",
      groups: [],
      questions: [
        {
          ...question,
          kind: "BLANKS",
          id: "q",
          groupId: null,
          media: [],
          choices: [],
          explanation: { text: "PRIVATE_EXPLANATION", answers: [] },
        },
      ],
    } as const;
    const quiz = quizSchema.parse(exam);
    expect(JSON.stringify(quizPublic(quiz))).not.toMatch(
      /miu|PRIVATE_EXPLANATION/u,
    );
    expect(scoreQuiz(quiz, { q: { slots: { b1: "miu" } } }).q).toBe(51);
  });

  it("accepts several kinds, inline blanks, and explanations even in an older specialized workbook", async () => {
    const book = await filled("true-false");
    book
      .getWorksheet("Questions")!
      .addRow(["Q99", "BLANKS", "Tôi [ở|sống ở] Việt Nam.", 2]);
    book.getWorksheet("WordBank")!.addRows([
      ["Q99", "ở"],
      ["Q99", "đến"],
    ]);
    book.getWorksheet("Explanations")!.addRows([
      ["Q99", "", "", "Giải thích chung"],
      ["Q99", "B1", "ở", "Giải thích đáp án"],
    ]);
    const { quiz, errors } = await parseQuizWorkbook(
      Buffer.from(await book.xlsx.writeBuffer()),
    );
    expect(errors).toEqual([]);
    expect(quiz?.questions.map(({ kind }) => kind)).toEqual([
      "TRUE_FALSE",
      "BLANKS",
    ]);
    expect(quiz?.questions[1]).toMatchObject({
      prompt: "Tôi {{1}} Việt Nam.",
      wordBank: ["ở", "đến"],
      explanation: {
        text: "Giải thích chung",
        answers: [{ target: "B1", answer: "ở", text: "Giải thích đáp án" }],
      },
    });
  });

  it("chooses the official result only among the latest returned grades of counted attempts", async () => {
    const { officialGrade } = await import("@qllh/domain");
    const attempts = [
      {
        number: 1,
        state: "RETAINED",
        grades: [
          { number: 1, state: "RETURNED", score: 9, maxScore: 10 },
          { number: 2, state: "RETURNED", score: 8, maxScore: 10 },
        ],
      },
      {
        number: 2,
        state: "SUBMITTED",
        grades: [{ number: 1, state: "RETURNED", score: 14, maxScore: 20 }],
      },
      {
        number: 3,
        state: "DRAFT",
        grades: [{ number: 1, state: "RETURNED", score: 20, maxScore: 20 }],
      },
    ];
    expect(officialGrade(attempts, "HIGHEST")?.score).toBe(8);
    expect(officialGrade(attempts, "LAST")?.score).toBe(14);
    expect(officialGrade(attempts, "FIRST")?.score).toBe(8);
  });
});

it("keeps question and option order stable for the same attempt without changing IDs", async () => {
  const { orderQuiz } =
    await import("../../frontend/src/features/m05/quiz/quiz-order");
  const { defaultQuizAssessment, quizPublic } = await import("@qllh/domain");
  const { quiz } = await parseQuizWorkbook(
    Buffer.from(await (await filled("mixed")).xlsx.writeBuffer()),
  );
  const publicQuiz = quizPublic({
    ...quiz!,
    assessment: {
      ...defaultQuizAssessment,
      shuffleQuestions: true,
      shuffleOptions: true,
    },
  });
  const first = orderQuiz(publicQuiz, "attempt-a");
  expect(orderQuiz(publicQuiz, "attempt-a")).toEqual(first);
  expect(
    orderQuiz(publicQuiz, "attempt-b").questions.map(({ id }) => id),
  ).not.toEqual(first.questions.map(({ id }) => id));
  expect(first.questions.map(({ id }) => id).sort()).toEqual(
    publicQuiz.questions.map(({ id }) => id).sort(),
  );
  for (const q of first.questions)
    expect(q.choices.map(({ id }) => id).sort()).toEqual(
      publicQuiz.questions
        .find(({ id }) => id === q.id)
        ?.choices.map(({ id }) => id)
        .sort(),
    );
});

it("imports table headings and given values separately from scored blanks", async () => {
  const book = await filled("blanks-table");
  const { quiz, errors } = await parseQuizWorkbook(
    Buffer.from(await book.xlsx.writeBuffer()),
  );
  expect(errors).toEqual([]);
  const table = quiz?.questions.find(({ kind }) => kind === "TABLE");
  expect(table?.table?.columnLabels.slice(0, 2)).toEqual([
    "Số cây ban đầu",
    "Số cây trồng thêm",
  ]);
  expect(table?.table?.cells).toEqual([
    { row: 1, column: 3, text: "Đọc đoạn văn" },
  ]);
  expect(table?.slots.map(({ row, column }) => [row, column])).toEqual([
    [1, 1],
    [1, 2],
  ]);
  book
    .getWorksheet("TableCells")!
    .addRow(["Q05", "TEXT", 1, 1, "Overlaps an answer"]);
  const rejected = await parseQuizWorkbook(
    Buffer.from(await book.xlsx.writeBuffer()),
  );
  expect(rejected.errors).toContainEqual(
    expect.objectContaining({ sheet: "TableCells", code: "ID" }),
  );
});
