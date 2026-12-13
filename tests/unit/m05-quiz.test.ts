// @vitest-environment node
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import {
  quizProblems,
  quizSchema,
  quizPublic,
  scoreQuiz,
  type Locale,
} from "@qllh/domain";
import {
  makeQuizWorkbook,
  parseQuizWorkbook,
} from "../../backend/services/src/m05/quiz/workbook";
import {
  settingsCopy,
  workbookCopy,
} from "../../backend/services/src/m05/quiz/workbook-guide";

const requireFromServices = createRequire(
  new URL("../../backend/services/package.json", import.meta.url),
);
const { Workbook } = requireFromServices(
  "exceljs",
) as typeof import("../../backend/services/node_modules/exceljs");
type Book = InstanceType<typeof Workbook>;

async function template(locale: Locale = "vi") {
  const book = new Workbook();
  await book.xlsx.load(Uint8Array.from(await makeQuizWorkbook(locale)).buffer);
  return book;
}

/** Điền dữ liệu vào từ dòng 3 (dòng 2 là gợi ý). */
function put(book: Book, sheet: string, rows: string[][], from = 3) {
  const target = book.getWorksheet(sheet)!;
  rows.forEach((values, index) => {
    target.getRow(from + index).values = values;
  });
}

async function filled(locale: Locale = "vi") {
  const book = await template(locale);
  const copy = workbookCopy[locale];
  put(book, copy.sheets.questions, copy.example.questions);
  put(book, copy.sheets.passages, copy.example.passages);
  return book;
}

const parse = async (book: Book) =>
  parseQuizWorkbook(Buffer.from(await book.xlsx.writeBuffer()));

describe("M05 quiz workbook", () => {
  it.each(["vi", "en", "zh-CN"] as const)(
    "imports every example row of the %s template",
    async (locale) => {
      const copy = workbookCopy[locale];
      const blank = await template(locale);
      expect(blank.worksheets.map(({ name }) => name)).toEqual([
        settingsCopy[locale].sheet,
        copy.sheets.questions,
        copy.sheets.passages,
        copy.sheets.guide,
        copy.sheets.example,
        "Meta",
      ]);
      expect(blank.getWorksheet("Meta")!.state).toBe("hidden");
      expect(
        blank.getWorksheet(copy.sheets.guide)!.actualRowCount,
      ).toBeGreaterThan(10);
      expect(
        blank.getWorksheet(copy.sheets.example)!.getRow(2).getCell(2).text,
      ).toBe(copy.example.questions[0]![1]);
      expect((await parse(blank)).errors).toContainEqual(
        expect.objectContaining({ code: "LIMIT" }),
      );

      const { errors, quiz } = await parse(await filled(locale));
      expect(errors).toEqual([]);
      expect(quiz!.questions.map(({ kind }) => kind)).toEqual([
        "SINGLE",
        "TRUE_FALSE",
        "MULTIPLE",
        "BLANKS",
        "SHORT",
        "REWRITE",
        "ESSAY",
      ]);
      expect(quiz!.groups).toHaveLength(1);
      expect(quizProblems(quiz!, 1000)).toEqual([]);
    },
  );

  it("reads letters, true/false words, inline blanks and case rules", async () => {
    const { quiz } = await parse(await filled("vi"));
    const [single, trueFalse, multiple, blanks, short, rewrite, essay] =
      quiz!.questions;
    expect(single!.choices.map(({ id }) => id)).toEqual(["A", "B", "C", "D"]);
    expect(single!.key?.choices).toEqual(["A"]);
    expect(single!.explanation?.text).toBe("你好 = xin chào.");
    expect(trueFalse!.key?.choices).toEqual(["FALSE"]);
    expect(trueFalse!.groupId).toBe(quiz!.groups[0]!.id);
    expect(multiple!.groupId).toBe(quiz!.groups[0]!.id);
    expect(multiple!.key?.choices).toEqual(["A", "B"]);
    expect(blanks).toMatchObject({
      prompt: "我{{1}}越南人。我{{2}}汉语。",
      wordBank: ["是", "学", "去"],
    });
    expect(short!.key).toMatchObject({
      accepted: { text: ["xièxie", "xiexie"] },
      caseSensitive: false,
    });
    expect(rewrite!.key?.caseSensitive).toBe(true);
    expect(essay!.key).toBeNull();
    const scores = scoreQuiz(quiz!, {
      [multiple!.id]: { choices: ["B", "A"] },
      [blanks!.id]: { slots: { B1: "是", B2: "学习" } },
      [short!.id]: { text: "  XIEXIE " },
      [essay!.id]: { text: "..." },
    });
    expect(scores).toMatchObject({
      [multiple!.id]: 200,
      [blanks!.id]: 200,
      [short!.id]: 100,
      [essay!.id]: null,
    });
    expect(
      quizPublic(quiz!).questions.every(
        (question) => !Object.hasOwn(question, "key"),
      ),
    ).toBe(true);
  });

  it("accepts type codes and other languages, skips # rows and keeps passages together", async () => {
    const book = await template("vi");
    put(book, "Đoạn văn", [["bai 1", "", "Đoạn văn mẫu"]]);
    put(book, "Câu hỏi", [
      ["single", "Câu 1", "1", "x", "y", "", "", "", "", "b"],
      [
        "True/False",
        "Câu 2",
        "0,5",
        "",
        "",
        "",
        "",
        "",
        "",
        "Đúng",
        "",
        "BAI 1",
      ],
      ["# ghi chú", "bỏ qua"],
      ["ESSAY", "Câu 3", "1"],
      ["判断", "Câu 4", "1", "", "", "", "", "", "", "对", "", "Bai 1"],
      ["Multiple choice", "Câu 5", "1", "x", "y", "z", "", "", "", "AC"],
    ]);
    const { errors, quiz } = await parse(book);
    expect(errors).toEqual([]);
    expect(quiz!.groups).toMatchObject([
      { title: "bai 1", passage: "Đoạn văn mẫu" },
    ]);
    expect(quiz!.questions.map(({ prompt }) => prompt)).toEqual([
      "Câu 1",
      "Câu 2",
      "Câu 4",
      "Câu 3",
      "Câu 5",
    ]);
    expect(quiz!.questions[1]!.points).toBe(50);
    expect(quiz!.questions[4]!.key?.choices).toEqual(["A", "C"]);
  });

  it("reports the sheet, row and column of each mistake", async () => {
    const book = await template("vi");
    put(book, "Câu hỏi", [
      ["Một đáp án", "Câu 1", "1.234", "x", "y", "", "", "", "", "A"],
      ["Nhiều đáp án", "Câu 2", "1", "x", "y", "", "", "", "", "A"],
      ["Đúng/Sai", "Câu 3", "1", "", "", "", "", "", "", "Có lẽ", "", "DV9"],
      ["TABLE", "Câu 4", "1"],
      ["Điền chỗ trống", "Không có ô trống", "1"],
    ]);
    const { errors, quiz } = await parse(book);
    expect(quiz).toBeUndefined();
    expect(errors).toEqual(
      expect.arrayContaining([
        { sheet: "Câu hỏi", row: 3, column: "Điểm", code: "POINTS" },
        { sheet: "Câu hỏi", row: 4, column: "Đáp án đúng", code: "KEY" },
        { sheet: "Câu hỏi", row: 5, column: "Đáp án đúng", code: "KEY" },
        { sheet: "Câu hỏi", row: 5, column: "Đoạn văn", code: "REFERENCE" },
        { sheet: "Câu hỏi", row: 6, column: "Dạng câu", code: "TYPE" },
        { sheet: "Câu hỏi", row: 7, column: "Câu hỏi", code: "BLANKS" },
      ]),
    );
  });

  it("reads assignment settings and keeps empty values unchanged", async () => {
    const book = await template("vi");
    const sheet = book.getWorksheet("Cài đặt")!;
    const set = (label: string, value: string) => {
      sheet.eachRow((row) => {
        if (row.getCell(1).text === label) row.getCell(2).value = value;
      });
    };
    set("Tiêu đề bài tập", "Kiểm tra bài 2");
    set("Hướng dẫn cho học viên", "Làm cẩn thận.");
    set("Số lượt làm", "3");
    set("Thời gian mỗi lượt (phút)", "Không giới hạn");
    set("Điểm chính thức", "Lượt có điểm cao nhất");
    set("Hiển thị đề", "Mỗi trang một câu");
    set("Trộn thứ tự câu", "Có");
    set("Trả điểm", "Tự trả điểm");
    const { errors, settings, quiz } = await parse(book);
    expect(errors).toEqual([]);
    expect(quiz?.questions).toEqual([]);
    expect(settings).toEqual({
      title: "Kiểm tra bài 2",
      instructions: "Làm cẩn thận.",
      returnMode: "AUTO",
      assessment: {
        attempts: 3,
        minutes: null,
        result: "HIGHEST",
        layout: "ONE",
        shuffleQuestions: true,
      },
    });
    set("Số lượt làm", "50");
    sheet.getCell("A20").value = "Mục lạ";
    sheet.getCell("B20").value = "x";
    expect((await parse(book)).errors).toEqual([
      { sheet: "Cài đặt", row: 4, column: "Giá trị", code: "VALUE" },
      { sheet: "Cài đặt", row: 20, column: "Mục", code: "SETTING" },
    ]);
  });

  it("rejects a question repeated in the same workbook", async () => {
    const book = await template("vi");
    put(book, "Câu hỏi", [
      ["Một đáp án", "Câu A", "1", "x", "y", "", "", "", "", "A"],
      ["Một đáp án", "  câu   a ", "2", "X", "Y", "", "", "", "", "B"],
      ["Một đáp án", "Câu A", "1", "x", "z", "", "", "", "", "A"],
      ["Trả lời ngắn", "Câu B", "1", "", "", "", "", "", "", "a | b"],
      ["Trả lời ngắn", "Câu B", "1", "", "", "", "", "", "", "c"],
    ]);
    const { errors, quiz } = await parse(book);
    expect(quiz).toBeUndefined();
    expect(errors).toEqual([
      {
        sheet: "Câu hỏi",
        row: 4,
        column: "Câu hỏi",
        code: "DUPLICATE",
        detail: "3",
      },
    ]);
  });

  it("rejects formulas, renamed headers and older templates", async () => {
    const book = await filled("vi");
    const sheet = book.getWorksheet("Câu hỏi")!;
    sheet.getCell("C3").value = { formula: "1+1", result: 2 };
    expect(await parse(book)).toMatchObject({ errors: [{ code: "PACKAGE" }] });
    sheet.getCell("C3").value = "1";
    sheet.getCell("B1").value = "Đề";
    expect((await parse(book)).errors).toContainEqual(
      expect.objectContaining({ row: 1, code: "HEADERS" }),
    );
    sheet.getCell("B1").value = "Câu hỏi";
    book.getWorksheet("Meta")!.getCell("B1").value = 1;
    expect(await parse(book)).toMatchObject({ errors: [{ code: "TEMPLATE" }] });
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
  const { quiz } = await parse(await filled("vi"));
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
