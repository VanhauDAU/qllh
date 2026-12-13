import { randomUUID } from "node:crypto";
import type ExcelJS from "exceljs";
import {
  applyBlankSource,
  choiceQuestion,
  quizKinds,
  quizQuestionProblems,
  quizSchema,
  quizTemplates,
  quizTableFor,
  quizTableLimits,
  slotQuestion,
  quizTotal,
  type Locale,
  type Quiz,
  type QuizQuestion,
} from "@qllh/domain";
import { inspectWorkbook } from "./package";
import { exampleRows, workbookGuide } from "./workbook-guide";
export { workbookBytes } from "./package";

type Template = (typeof quizTemplates)[number];
const columns = {
  Groups: ["group_id", "title", "passage"],
  Questions: [
    "question_id",
    "type",
    "prompt",
    "points",
    "group_id",
    "scoring",
    "case_sensitive",
  ],
  Options: ["question_id", "option_id", "text"],
  Slots: ["question_id", "slot_id", "label", "points", "row", "column"],
  Answers: ["question_id", "target_id", "accepted"],
  Explanations: ["question_id", "target_id", "answer", "explanation"],
  WordBank: ["question_id", "word"],
  TableCells: ["question_id", "kind", "row", "column", "text"],
} as const;

export const workbookTemplates: Record<
  Template,
  readonly QuizQuestion["kind"][]
> = {
  mixed: quizKinds,
  "true-false": ["TRUE_FALSE"],
  choice: ["SINGLE", "MULTIPLE"],
  "blanks-table": ["BLANKS", "TABLE"],
  writing: ["SHORT", "REWRITE", "ESSAY"],
  "reading-listening": quizKinds,
};

function addSheet(
  book: ExcelJS.Workbook,
  name: string,
  headers: readonly string[],
) {
  const sheet = book.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.addRow([...headers]);
  sheet.getRow(1).font = {
    bold: true,
    color: { argb: "FFFFFFFF" },
    name: "Aptos",
  };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1D4D42" },
  };
  headers.forEach((header, index) => {
    sheet.getColumn(index + 1).width = [
      "prompt",
      "passage",
      "text",
      "accepted",
      "explanation",
    ].includes(header)
      ? 48
      : 22;
    if (
      header.endsWith("_id") ||
      [
        "prompt",
        "passage",
        "text",
        "accepted",
        "label",
        "answer",
        "explanation",
        "word",
      ].includes(header)
    )
      sheet.getColumn(index + 1).numFmt = "@";
  });
  return sheet;
}

export async function makeQuizWorkbook(template: Template, locale: Locale) {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const guide = workbookGuide[locale];
  const instructions = addSheet(book, "Instructions", guide.headers);
  instructions.getColumn(1).width = 25;
  instructions.getColumn(2).width = 96;
  instructions.getRow(1).height = 22;
  const heading = instructions.addRow([guide.title]);
  heading.font = { bold: true, size: 14, name: "Aptos" };
  for (const line of guide.steps) {
    const row = instructions.addRow(line);
    row.alignment = { wrapText: true, vertical: "middle" };
    row.getCell(1).font = { name: "Aptos", bold: true };
    row.height = 55;
  }
  const meta = addSheet(book, "Meta", ["format", "version", "template"]);
  meta.addRow(["QLLH_QUIZ", 1, template]);
  for (const [name, headers] of Object.entries(columns))
    addSheet(book, name, headers);
  const questions = book.getWorksheet("Questions")!;
  const allowedTypes = workbookTemplates[template];
  for (let row = 2; row <= 101; row++) {
    questions.getCell(`B${row}`).dataValidation = {
      type: "list",
      allowBlank: true,
      showErrorMessage: true,
      formulae: [`"${quizKinds.join(",")}"`],
    };
  }
  const examples = exampleRows(
    allowedTypes,
    locale,
    template === "mixed" || template === "reading-listening",
  );
  for (const [name, headers] of Object.entries(columns)) {
    const sheet = addSheet(book, `Example_${name}`, headers);
    sheet.addRows(examples[name as keyof typeof examples]);
    sheet.getColumn(3).alignment = { wrapText: true, vertical: "top" };
  }
  return book.xlsx.writeBuffer();
}

type ErrorRow = { sheet: string; row: number; column: string; code: string };
type ImportResult = { errors: ErrorRow[]; quiz?: Quiz };
type Source = { row: number; values: string[] };
const machineId = /^[a-zA-Z0-9_-]{1,64}$/u;

export async function parseQuizWorkbook(bytes: Buffer): Promise<ImportResult> {
  const errors: ErrorRow[] = [];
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
      errors: [{ sheet: "Workbook", row: 0, column: "", code: "PACKAGE" }],
    };
  }
  const meta = book.getWorksheet("Meta");
  const template = meta?.getCell("C2").text as Template;
  if (
    meta?.getCell("A2").text !== "QLLH_QUIZ" ||
    meta.getCell("B2").text !== "1" ||
    !Object.hasOwn(workbookTemplates, template)
  )
    return {
      errors: [{ sheet: "Meta", row: 2, column: "version", code: "TEMPLATE" }],
    };

  function rows(name: keyof typeof columns): Source[] {
    const sheet = book.getWorksheet(name);
    const headers = columns[name];
    if (
      !sheet &&
      (name === "Explanations" || name === "WordBank" || name === "TableCells")
    )
      return [];
    if (
      !sheet ||
      headers.some(
        (header, index) => sheet.getRow(1).getCell(index + 1).text !== header,
      )
    ) {
      issue(name, 1, "", "HEADERS");
      return [];
    }
    const entries: Source[] = [];
    sheet.eachRow((row, number) => {
      if (number === 1) return;
      row.eachCell((cell, col) => {
        if (
          col > headers.length ||
          ![
            ExcelJS.ValueType.Null,
            ExcelJS.ValueType.Number,
            ExcelJS.ValueType.String,
            ExcelJS.ValueType.RichText,
            ExcelJS.ValueType.Boolean,
          ].includes(cell.type)
        )
          issue(name, number, headers[col - 1] ?? cell.address, "VALUE");
      });
      const values = headers.map((_, i) => row.getCell(i + 1).text);
      if (values.some((value) => value.trim()))
        entries.push({ row: number, values });
    });
    return entries;
  }

  const points = (value: string) => {
    const canonical = value.trim().replace(",", ".");
    return /^\d+(?:\.\d{1,2})?$/u.test(canonical)
      ? Math.round(Number(canonical) * 100)
      : -1;
  };
  const groups = new Map<string, Quiz["groups"][number]>();
  for (const {
    row,
    values: [id = "", title = "", passage = ""],
  } of rows("Groups")) {
    if (!machineId.test(id) || groups.has(id))
      issue("Groups", row, "group_id", "ID");
    else if (
      !title.trim() ||
      !passage.trim() ||
      title.length > 300 ||
      passage.length > 30_000
    )
      issue("Groups", row, "passage", "VALUE");
    else groups.set(id, { id: randomUUID(), title, passage, media: [] });
  }
  const questions = new Map<string, { row: number; q: QuizQuestion }>();
  for (const {
    row,
    values: [
      id = "",
      type = "",
      prompt = "",
      score = "",
      group = "",
      scoring = "",
      sensitive = "",
    ],
  } of rows("Questions")) {
    const kind = type.trim().toUpperCase() as QuizQuestion["kind"];
    if (!machineId.test(id) || questions.has(id)) {
      issue("Questions", row, "question_id", "ID");
      continue;
    }
    if (!quizKinds.includes(kind)) {
      issue("Questions", row, "type", "TYPE");
      continue;
    }
    if (group && !groups.has(group))
      issue("Questions", row, "group_id", "REFERENCE");
    if (
      !["", "AUTO", "MANUAL"].includes(scoring.toUpperCase()) ||
      (scoring.toUpperCase() === "MANUAL" &&
        !["SHORT", "REWRITE", "ESSAY"].includes(kind))
    )
      issue("Questions", row, "scoring", "VALUE");
    if (!["", "TRUE", "FALSE"].includes(sensitive.toUpperCase()))
      issue("Questions", row, "case_sensitive", "VALUE");
    const amount = points(score);
    if (amount <= 0 || amount > 100_000)
      issue("Questions", row, "points", "POINTS");
    questions.set(id, {
      row,
      q: {
        id: randomUUID(),
        kind,
        prompt,
        points: amount,
        groupId: groups.get(group)?.id ?? null,
        choices: [],
        slots: [],
        media: [],
        key:
          kind === "ESSAY" || scoring.toUpperCase() === "MANUAL"
            ? null
            : {
                choices: [],
                accepted: Object.create(null) as Record<string, string[]>,
                caseSensitive: sensitive.toUpperCase() !== "FALSE",
              },
      },
    });
  }

  for (const {
    row,
    values: [code = "", id = "", text = ""],
  } of rows("Options")) {
    const q = questions.get(code)?.q;
    if (!q || !["SINGLE", "MULTIPLE"].includes(q.kind))
      issue("Options", row, "question_id", "REFERENCE");
    else if (
      !machineId.test(id) ||
      q.choices.some((choice) => choice.id === id)
    )
      issue("Options", row, "option_id", "ID");
    else if (!text.trim() || text.length > 2000)
      issue("Options", row, "text", "VALUE");
    else q.choices.push({ id, text });
  }
  for (const {
    row,
    values: [
      code = "",
      id = "",
      label = "",
      value = "",
      line = "",
      column = "",
    ],
  } of rows("Slots")) {
    const q = questions.get(code)?.q;
    if (!q || !slotQuestion(q.kind))
      issue("Slots", row, "question_id", "REFERENCE");
    else if (!machineId.test(id) || q.slots.some((slot) => slot.id === id))
      issue("Slots", row, "slot_id", "ID");
    else if (points(value) < 1 || points(value) > 100_000)
      issue("Slots", row, "points", "POINTS");
    else if (
      q.kind === "TABLE" &&
      (!/^\d+$/u.test(line) ||
        Number(line) < 1 ||
        Number(line) > 20 ||
        !/^\d+$/u.test(column) ||
        Number(column) < 1 ||
        Number(column) > 10)
    )
      issue("Slots", row, "row", "VALUE");
    else
      q.slots.push({
        id,
        label,
        points: points(value),
        row: q.kind === "TABLE" ? Number(line) : 1,
        column: q.kind === "TABLE" ? Number(column) : 1,
      });
  }
  for (const {
    row,
    values: [code = "", target = "", value = ""],
  } of rows("Answers")) {
    const q = questions.get(code)?.q;
    if (!q?.key) {
      issue("Answers", row, "question_id", "REFERENCE");
      continue;
    }
    if (choiceQuestion(q.kind)) {
      const valid =
        q.kind === "TRUE_FALSE"
          ? ["TRUE", "FALSE"].includes(target)
          : q.choices.some((c) => c.id === target);
      if (!valid || q.key.choices.includes(target))
        issue("Answers", row, "target_id", "REFERENCE");
      else q.key.choices.push(target);
    } else if (
      (slotQuestion(q.kind)
        ? q.slots.some((slot) => slot.id === target)
        : target === "text") &&
      value.trim() &&
      value.length <= 2000
    ) {
      (q.key.accepted[target] ??= []).push(value);
    } else {
      issue("Answers", row, "accepted", "VALUE");
    }
  }
  for (const data of questions.values()) {
    const { q } = data;
    if (q.kind !== "BLANKS" || q.slots.length || !q.prompt.includes("["))
      continue;
    let blank = 0;
    data.q = {
      ...q,
      ...applyBlankSource(
        q,
        q.prompt,
        () => `B${++blank}`,
        (position) => String(position),
      ),
    };
  }
  for (const {
    row,
    values: [code = "", word = ""],
  } of rows("WordBank")) {
    const q = questions.get(code)?.q;
    if (q?.kind !== "BLANKS")
      issue("WordBank", row, "question_id", "REFERENCE");
    else if (
      !word.trim() ||
      word.length > 2000 ||
      (q.wordBank?.length ?? 0) >= 80
    )
      issue("WordBank", row, "word", "VALUE");
    else (q.wordBank ??= []).push(word.trim());
  }
  for (const {
    row,
    values: [code = "", target = "", answer = "", text = ""],
  } of rows("Explanations")) {
    const q = questions.get(code)?.q;
    if (!q) {
      issue("Explanations", row, "question_id", "REFERENCE");
      continue;
    }
    if (!text.trim() || text.length > 2000) {
      issue("Explanations", row, "explanation", "VALUE");
      continue;
    }
    const explanation = (q.explanation ??= { text: "", answers: [] });
    if (!target && !answer && !explanation.text) {
      explanation.text = text;
    } else if (!target) {
      issue("Explanations", row, "target_id", "VALUE");
    } else {
      const valid = choiceQuestion(q.kind)
        ? !answer &&
          (q.kind === "TRUE_FALSE"
            ? ["TRUE", "FALSE"].includes(target)
            : q.choices.some(({ id }) => id === target))
        : !!answer.trim() &&
          (slotQuestion(q.kind)
            ? q.slots.some(({ id }) => id === target)
            : target === "text") &&
          q.key?.accepted[target]?.some(
            (entry) => entry.trim() === answer.trim(),
          );
      if (
        !valid ||
        explanation.answers.some(
          (entry) =>
            entry.target === target &&
            entry.answer === (answer.trim() || undefined),
        )
      ) {
        issue("Explanations", row, "target_id", "REFERENCE");
      } else
        explanation.answers.push({
          target,
          ...(answer.trim() ? { answer: answer.trim() } : {}),
          text,
        });
    }
  }
  const usedCells = new Set<string>();
  for (const {
    row,
    values: [code = "", type = "", rowValue = "", columnValue = "", text = ""],
  } of rows("TableCells")) {
    const q = questions.get(code)?.q;
    if (q?.kind !== "TABLE") {
      issue("TableCells", row, "question_id", "REFERENCE");
      continue;
    }
    const kind = type.trim().toUpperCase();
    if (!["ROW_HEADER", "COLUMN_HEADER", "TEXT"].includes(kind)) {
      issue("TableCells", row, "kind", "TYPE");
      continue;
    }
    const r = rowValue.trim() ? Number(rowValue) : 0;
    const c = columnValue.trim() ? Number(columnValue) : 0;
    if (
      kind !== "COLUMN_HEADER"
        ? !Number.isInteger(r) || r < 1 || r > quizTableLimits.rows
        : r !== 0
    ) {
      issue("TableCells", row, "row", "VALUE");
      continue;
    }
    if (
      kind !== "ROW_HEADER"
        ? !Number.isInteger(c) || c < 1 || c > quizTableLimits.columns
        : c !== 0
    ) {
      issue("TableCells", row, "column", "VALUE");
      continue;
    }
    if (!text.trim() || text.length > quizTableLimits.text) {
      issue("TableCells", row, "text", "VALUE");
      continue;
    }
    const coordinate = `${code}:${r}:${c}`;
    if (
      usedCells.has(coordinate) ||
      (kind === "TEXT" &&
        q.slots.some((slot) => slot.row === r && slot.column === c))
    ) {
      issue("TableCells", row, "row", "ID");
      continue;
    }
    usedCells.add(coordinate);
    const table = (q.table ??= quizTableFor(q));
    while (table.rowLabels.length < r) table.rowLabels.push("");
    while (table.columnLabels.length < c) table.columnLabels.push("");
    if (kind === "ROW_HEADER") table.rowLabels[r - 1] = text;
    else if (kind === "COLUMN_HEADER") table.columnLabels[c - 1] = text;
    else table.cells.push({ row: r, column: c, text });
  }
  for (const { row, q } of questions.values()) {
    for (const problem of quizQuestionProblems(q))
      issue(
        "Questions",
        row,
        problem === "QUESTION" ? "prompt" : "question_id",
        problem,
      );
  }
  const candidate = {
    returnMode: "TEACHER",
    questions: [...questions.values()].map(({ q }) => q),
    groups: [...groups.values()],
  };
  const parsed = quizSchema.safeParse(candidate);
  if (
    !parsed.success ||
    !questions.size ||
    (parsed.success && quizTotal(parsed.data) > 100_000)
  )
    issue("Questions", 1, "points", "LIMIT");
  return errors.length || !parsed.success
    ? { errors }
    : { errors, quiz: parsed.data };
}
