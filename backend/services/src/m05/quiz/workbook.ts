import { randomUUID } from "node:crypto";
import type ExcelJS from "exceljs";
import {
  applyBlankSource,
  locales,
  M05_LIMITS,
  quizQuestionOrder,
  quizQuestionProblems,
  quizQuestionSignature,
  quizSchema,
  quizTotal,
  type Locale,
  type Quiz,
  type QuizAssessment,
  type QuizQuestion,
} from "@qllh/domain";
import { inspectWorkbook } from "./package";
import {
  importKinds,
  isUnlimited,
  optionLetters,
  readBoolean,
  readChoice,
  readKind,
  readSettingKey,
  settingKeys,
  settingsCopy,
  workbookCopy,
} from "./workbook-guide";
export { workbookBytes } from "./package";

/**
 * Mẫu Excel nhập câu hỏi (phiên bản 3): mỗi dòng một câu ở trang "Câu hỏi",
 * đoạn văn dùng chung ở trang "Đoạn văn". Trang hướng dẫn và ví dụ không được đọc.
 */
const FORMAT = "QLLH_QUIZ";
const VERSION = "3";
const firstDataRow = 3;
const dataRows = 300;
const brand = "FF1D4D42";

const column = {
  kind: 0,
  prompt: 1,
  points: 2,
  options: 3,
  answer: 9,
  explanation: 10,
  passage: 11,
  caseSensitive: 12,
  wordBank: 13,
} as const;
/** exceljs có `dataValidations.add` nhưng bản khai báo kiểu chưa có. */
type SheetValidations = {
  dataValidations: { add(range: string, rule: ExcelJS.DataValidation): void };
};
const questionWidths = [18, 52, 9, 18, 18, 18, 18, 18, 18, 22, 32, 12, 14, 24];
const passageWidths = [14, 32, 90];

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Aptos" };
  row.alignment = { vertical: "middle", wrapText: true };
  row.height = 30;
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: brand },
    };
  });
}

function styleHint(row: ExcelJS.Row) {
  row.font = {
    italic: true,
    color: { argb: "FF5B6B66" },
    name: "Aptos",
    size: 10,
  };
  row.alignment = { vertical: "top", wrapText: true };
  row.height = 42;
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFEFF5F3" },
    };
  });
}

function addTable(
  book: ExcelJS.Workbook,
  name: string,
  headers: string[],
  widths: number[],
  hint?: string[],
) {
  const sheet = book.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: hint ? 2 : 1 }],
  });
  styleHeader(sheet.addRow(headers));
  if (hint) styleHint(sheet.addRow(hint));
  widths.forEach((width, index) => {
    const col = sheet.getColumn(index + 1);
    col.width = width;
    col.numFmt = "@";
    col.alignment = { vertical: "top", wrapText: true };
  });
  return sheet;
}

export async function makeQuizWorkbook(locale: Locale) {
  const { default: ExcelJS } = await import("exceljs");
  const copy = workbookCopy[locale];
  const book = new ExcelJS.Workbook();
  book.creator = "QLLH";

  const setup = settingsCopy[locale];
  const settings = addTable(book, setup.sheet, setup.headers, [30, 48, 58]);
  for (const key of settingKeys) {
    const [label, hint] = setup.rows[key];
    const row = settings.addRow([label, "", hint]);
    row.getCell(1).font = { bold: true, name: "Aptos" };
    row.getCell(3).font = {
      italic: true,
      color: { argb: "FF5B6B66" },
      name: "Aptos",
      size: 10,
    };
    row.height = key === "instructions" ? 60 : 22;
  }
  const settingsValidations = (settings as unknown as SheetValidations)
    .dataValidations;
  const rowOf = (key: (typeof settingKeys)[number]) =>
    `B${settingKeys.indexOf(key) + 2}`;
  const listRule = (values: string[]): ExcelJS.DataValidation => ({
    type: "list",
    allowBlank: true,
    showErrorMessage: true,
    formulae: [`"${values.join(",")}"`],
  });
  settingsValidations.add(
    rowOf("result"),
    listRule(Object.values(setup.result)),
  );
  settingsValidations.add(
    rowOf("layout"),
    listRule(Object.values(setup.layout)),
  );
  settingsValidations.add(
    rowOf("returnMode"),
    listRule(Object.values(setup.returnMode)),
  );
  for (const key of [
    "shuffleQuestions",
    "shuffleOptions",
    "trackTabSwitches",
    "fullscreen",
  ] as const)
    settingsValidations.add(rowOf(key), listRule([copy.yes, copy.no]));

  const questions = addTable(
    book,
    copy.sheets.questions,
    copy.questionHeaders,
    questionWidths,
    copy.questionHint,
  );
  const kinds = importKinds.map((kind) => copy.kinds[kind]).join(",");
  // Thêm theo vùng: đặt từng ô làm exceljs ghi các vùng chồng nhau và Excel báo lỗi.
  const validations = (questions as unknown as SheetValidations)
    .dataValidations;
  const last = firstDataRow + dataRows - 1;
  validations.add(`A${firstDataRow}:A${last}`, {
    type: "list",
    allowBlank: true,
    showErrorMessage: true,
    formulae: [`"${kinds}"`],
  });
  validations.add(`M${firstDataRow}:M${last}`, {
    type: "list",
    allowBlank: true,
    showErrorMessage: true,
    formulae: [`"${copy.yes},${copy.no}"`],
  });
  addTable(
    book,
    copy.sheets.passages,
    copy.passageHeaders,
    passageWidths,
    copy.passageHint,
  );

  const guide = book.addWorksheet(copy.sheets.guide);
  guide.getColumn(1).width = 26;
  guide.getColumn(2).width = 100;
  const title = guide.addRow([copy.guide.title]);
  title.font = { bold: true, size: 15, name: "Aptos", color: { argb: brand } };
  title.height = 26;
  const intro = guide.addRow(["", copy.guide.intro]);
  intro.alignment = { wrapText: true, vertical: "top" };
  intro.height = 36;
  guide.addRow([]);
  for (const [label, text] of [setup.guide, ...copy.guide.steps]) {
    const row = guide.addRow([label, text]);
    row.alignment = { wrapText: true, vertical: "top" };
    row.getCell(1).font = { bold: true, name: "Aptos" };
    row.height = Math.max(20, Math.ceil(text.length / 95) * 17);
  }

  const example = addTable(
    book,
    copy.sheets.example,
    copy.questionHeaders,
    questionWidths,
  );
  example.addRows(copy.example.questions);
  example.addRow([]);
  styleHeader(example.addRow(copy.passageHeaders));
  example.addRows(copy.example.passages);

  const meta = book.addWorksheet("Meta", { state: "hidden" });
  meta.addRow([FORMAT, VERSION, locale]);
  return book.xlsx.writeBuffer();
}

export type WorkbookError = {
  sheet: string;
  row: number;
  column: string;
  code: string;
  /** Với DUPLICATE: dòng của câu xuất hiện trước. */
  detail?: string;
};
/** Cài đặt đọc từ trang "Cài đặt"; mục không có nghĩa là giữ nguyên. */
export type WorkbookSettings = {
  title?: string;
  instructions?: string;
  returnMode?: Quiz["returnMode"];
  assessment?: Partial<QuizAssessment>;
};
type ImportResult = {
  errors: WorkbookError[];
  quiz?: Quiz;
  settings?: WorkbookSettings;
};
type Source = { row: number; values: string[] };

const fold = (value: string) => value.normalize("NFC").trim().toLowerCase();
const list = (value: string) =>
  value
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);

function readPoints(value: string) {
  const canonical = value.trim().replace(",", ".");
  return /^\d+(?:\.\d{1,2})?$/u.test(canonical)
    ? Math.round(Number(canonical) * 100)
    : -1;
}

export async function parseQuizWorkbook(bytes: Buffer): Promise<ImportResult> {
  const errors: WorkbookError[] = [];
  const issue = (sheet: string, row: number, column: string, code: string) => {
    if (errors.length < 100) errors.push({ sheet, row, column, code });
  };
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  try {
    await inspectWorkbook(bytes);
    await book.xlsx.load(Uint8Array.from(bytes).buffer);
  } catch {
    return {
      errors: [{ sheet: "", row: 0, column: "", code: "PACKAGE" }],
    };
  }

  const meta = book.getWorksheet("Meta");
  const find = (key: "questions" | "passages") => {
    for (const locale of locales) {
      const sheet = book.getWorksheet(workbookCopy[locale].sheets[key]);
      if (sheet) return sheet;
    }
    return undefined;
  };
  const questionSheet = find("questions");
  if (
    (meta &&
      (meta.getCell("A1").text !== FORMAT ||
        meta.getCell("B1").text !== VERSION)) ||
    !questionSheet
  )
    return { errors: [{ sheet: "", row: 0, column: "", code: "TEMPLATE" }] };

  function readSettings(): WorkbookSettings | undefined {
    const sheet = locales
      .map((locale) => book.getWorksheet(settingsCopy[locale].sheet))
      .find(Boolean);
    if (!sheet) return undefined;
    const valueHeader = sheet.getRow(1).getCell(2).text.trim();
    const result: WorkbookSettings = {};
    const assessment: Partial<QuizAssessment> = {};
    const seen = new Set<string>();
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      const label = row.getCell(1).text;
      const value = row.getCell(2).text.trim();
      if (!label.trim() || label.trim().startsWith("#")) return;
      const key = readSettingKey(label);
      const fail = () => issue(sheet.name, number, valueHeader, "VALUE");
      if (!key || seen.has(key)) {
        issue(sheet.name, number, sheet.getRow(1).getCell(1).text, "SETTING");
        return;
      }
      seen.add(key);
      if (!value) return;
      switch (key) {
        case "title":
          if (value.length > M05_LIMITS.titleMax) fail();
          else result.title = value;
          return;
        case "instructions":
          if (value.length > 30_000) fail();
          else result.instructions = row.getCell(2).text;
          return;
        case "attempts":
        case "minutes": {
          const max = key === "attempts" ? 20 : 480;
          if (isUnlimited(value)) assessment[key] = null;
          else if (/^\d+$/u.test(value) && +value >= 1 && +value <= max)
            assessment[key] = Number(value);
          else fail();
          return;
        }
        case "result": {
          const choice = readChoice(value, (copy) => copy.result);
          if (choice) assessment.result = choice;
          else fail();
          return;
        }
        case "layout": {
          const choice = readChoice(value, (copy) => copy.layout);
          if (choice) assessment.layout = choice;
          else fail();
          return;
        }
        case "returnMode": {
          const choice = readChoice(value, (copy) => copy.returnMode);
          if (choice) result.returnMode = choice;
          else fail();
          return;
        }
        default: {
          const flag = readBoolean(value);
          if (flag === null) fail();
          else assessment[key] = flag;
        }
      }
    });
    if (Object.keys(assessment).length) result.assessment = assessment;
    return Object.keys(result).length ? result : undefined;
  }

  /** Đọc một trang theo tiêu đề cột của bất kỳ ngôn ngữ nào. */
  function rows(
    sheet: ExcelJS.Worksheet | undefined,
    headerSets: string[][],
  ): { headers: string[]; entries: Source[] } {
    if (!sheet) return { headers: headerSets[0]!, entries: [] };
    const actual = headerSets[0]!.map((_, index) =>
      sheet
        .getRow(1)
        .getCell(index + 1)
        .text.trim(),
    );
    const headers = headerSets.find((set) =>
      set.every((header, index) => header === actual[index]),
    );
    if (!headers) {
      issue(sheet.name, 1, "", "HEADERS");
      return { headers: actual, entries: [] };
    }
    const entries: Source[] = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      const values = headers.map((_, i) => row.getCell(i + 1).text);
      if (values[0]!.trim().startsWith("#")) return;
      if (!values.some((value) => value.trim())) return;
      row.eachCell((cell, col) => {
        if (
          col <= headers.length &&
          ![
            ExcelJS.ValueType.Null,
            ExcelJS.ValueType.Number,
            ExcelJS.ValueType.String,
            ExcelJS.ValueType.RichText,
            ExcelJS.ValueType.Boolean,
          ].includes(cell.type)
        )
          issue(sheet.name, number, headers[col - 1]!, "VALUE");
      });
      entries.push({ row: number, values });
    });
    return { headers, entries };
  }

  const passageSheet = find("passages");
  const passages = rows(
    passageSheet,
    locales.map((locale) => workbookCopy[locale].passageHeaders),
  );
  const groups = new Map<string, Quiz["groups"][number]>();
  const passageName = passageSheet?.name ?? "";
  for (const {
    row,
    values: [code = "", title = "", passage = ""],
  } of passages.entries) {
    const key = fold(code);
    if (!key || key.length > 64 || groups.has(key)) {
      issue(passageName, row, passages.headers[0]!, "ID");
      continue;
    }
    const name = title.trim() || code.trim();
    if (name.length > 300) {
      issue(passageName, row, passages.headers[1]!, "VALUE");
      continue;
    }
    if (!passage.trim() || passage.length > 30_000) {
      issue(passageName, row, passages.headers[2]!, "VALUE");
      continue;
    }
    groups.set(key, { id: randomUUID(), title: name, passage, media: [] });
  }

  const settings = readSettings();
  const sheetName = questionSheet.name;
  const source = rows(
    questionSheet,
    locales.map((locale) => workbookCopy[locale].questionHeaders),
  );
  const header = (index: number) => source.headers[index] ?? "";
  const parsed: Array<{ row: number; q: QuizQuestion }> = [];
  const signatures = new Map<string, number>();
  for (const { row, values } of source.entries) {
    const at = (index: number) => values[index] ?? "";
    const fail = (index: number, code: string) =>
      issue(sheetName, row, header(index), code);
    const kind = readKind(at(column.kind));
    if (!kind || kind === "TABLE") {
      fail(column.kind, "TYPE");
      continue;
    }
    const points = readPoints(at(column.points));
    if (points <= 0 || points > 100_000) fail(column.points, "POINTS");

    const caseValue = at(column.caseSensitive).trim();
    const caseSensitive = caseValue ? readBoolean(caseValue) : true;
    if (caseSensitive === null) fail(column.caseSensitive, "VALUE");

    const passageCode = fold(at(column.passage));
    const group = passageCode ? groups.get(passageCode) : undefined;
    if (passageCode && !group) fail(column.passage, "REFERENCE");

    const options = optionLetters
      .map((letter, index) => ({
        id: letter,
        text: at(column.options + index).trim(),
      }))
      .filter(({ text }) => text);
    const choice = kind === "SINGLE" || kind === "MULTIPLE";
    if (!choice && options.length) fail(column.options, "VALUE");
    if (options.some(({ text }) => text.length > 2000))
      fail(column.options, "VALUE");

    const answer = at(column.answer).trim();
    let key: QuizQuestion["key"] = {
      choices: [],
      accepted: {},
      caseSensitive: caseSensitive ?? true,
    };
    if (choice) {
      const letters = /^[a-f]+$/iu.test(answer)
        ? [...answer.toUpperCase()]
        : answer
            .toUpperCase()
            .split(/[\s,;、，；]+/u)
            .filter(Boolean);
      if (
        !letters.length ||
        letters.some((letter) => !options.some(({ id }) => id === letter))
      )
        fail(column.answer, "KEY");
      key.choices = [...new Set(letters)];
    } else if (kind === "TRUE_FALSE") {
      const value = readBoolean(answer);
      if (value === null) fail(column.answer, "KEY");
      key.choices = value === null ? [] : [value ? "TRUE" : "FALSE"];
    } else if (kind === "SHORT" || kind === "REWRITE") {
      const accepted = list(answer);
      if (accepted.length > 20 || accepted.some((item) => item.length > 2000))
        fail(column.answer, "VALUE");
      key = accepted.length ? { ...key, accepted: { text: accepted } } : null;
    } else if (kind === "ESSAY") key = null;

    const words = list(at(column.wordBank));
    if (words.length && kind !== "BLANKS") fail(column.wordBank, "VALUE");
    if (words.length > 80 || words.some((word) => word.length > 2000))
      fail(column.wordBank, "VALUE");

    const explanation = at(column.explanation).trim();
    if (explanation.length > 2000) fail(column.explanation, "VALUE");

    let q: QuizQuestion = {
      id: randomUUID(),
      kind,
      prompt: at(column.prompt).trim(),
      points,
      groupId: group?.id ?? null,
      choices: choice ? options : [],
      slots: [],
      media: [],
      key,
      ...(explanation
        ? { explanation: { text: explanation, answers: [] } }
        : {}),
    };
    if (kind === "BLANKS") {
      if (answer) fail(column.answer, "VALUE");
      let blank = 0;
      q = {
        ...q,
        ...applyBlankSource(
          q,
          q.prompt,
          () => `B${++blank}`,
          (position) => String(position),
        ),
        ...(words.length ? { wordBank: words } : {}),
      };
      if (!q.slots.length || q.key?.blankDraft !== undefined) {
        fail(column.prompt, "BLANKS");
        continue;
      }
    }
    const signature = quizQuestionSignature(q);
    const earlier = signatures.get(signature);
    if (earlier !== undefined) {
      if (errors.length < 100)
        errors.push({
          sheet: sheetName,
          row,
          column: header(column.prompt),
          code: "DUPLICATE",
          detail: String(earlier),
        });
      continue;
    }
    signatures.set(signature, row);
    parsed.push({ row, q });
  }

  for (const { row, q } of parsed)
    for (const problem of quizQuestionProblems(q)) {
      const target =
        problem === "CHOICES"
          ? column.options
          : problem === "KEY"
            ? q.kind === "BLANKS"
              ? column.prompt
              : column.answer
            : problem === "SLOTS"
              ? column.points
              : q.prompt.trim()
                ? column.points
                : column.prompt;
      issue(sheetName, row, header(target), problem);
    }

  const candidate = quizSchema.safeParse({
    returnMode: "TEACHER",
    groups: [...groups.values()],
    questions: parsed.map(({ q }) => q),
  });
  if (
    !candidate.success ||
    (!parsed.length && !settings) ||
    quizTotal(candidate.data) > 100_000
  )
    issue(sheetName, 0, "", "LIMIT");
  if (errors.length || !candidate.success) return { errors };
  return {
    errors,
    ...(settings ? { settings } : {}),
    quiz: {
      ...candidate.data,
      questions: quizQuestionOrder(candidate.data),
    },
  };
}
