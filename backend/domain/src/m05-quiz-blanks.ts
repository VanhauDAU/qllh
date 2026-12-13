import type { QuizQuestion } from "./m05-quiz";

type Blanks = Pick<QuizQuestion, "prompt" | "points" | "slots" | "key">;
type SourcePart = string | { answers: string[] };

const internalBlank = /\{\{(\d+)\}\}/gu;
const escapeText = (value: string) => value.replace(/[\\[\]]/gu, "\\$&");
const escapeAnswer = (value: string) =>
  escapeText(value).replace(/\|/gu, "\\|");

export function blankSource(question: Blanks) {
  if (question.key?.blankDraft !== undefined) return question.key.blankDraft;
  const used = new Set<string>();
  const token = (id: string) =>
    `[${(question.key?.accepted[id] ?? []).map(escapeAnswer).join("|")}]`;

  let result = "";
  let offset = 0;
  for (const match of question.prompt.matchAll(internalBlank)) {
    result += escapeText(question.prompt.slice(offset, match.index));
    const slot = question.slots[Number(match[1]) - 1];
    result += slot && !used.has(slot.id) ? token(slot.id) : match[0];
    if (slot) used.add(slot.id);
    offset = match.index + match[0].length;
  }
  result += escapeText(question.prompt.slice(offset));
  const trailing = question.slots.filter((slot) => !used.has(slot.id));
  if (trailing.length) {
    if (result && !result.endsWith("\n")) result += "\n";
    result += trailing.map((slot) => token(slot.id)).join(" ");
  }
  return result;
}

function readSource(source: string): SourcePart[] | null {
  const parts: SourcePart[] = [];
  let value = "";
  let answers: string[] | null = null;
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    const next = source[i + 1] ?? "";
    if (
      char === "\\" &&
      (["\\", "[", "]"].includes(next) || (next === "|" && answers))
    ) {
      value += next;
      i++;
    } else if (char === "[") {
      if (answers) return null;
      if (value) parts.push(value);
      answers = [];
      value = "";
    } else if (char === "]" && answers) {
      answers.push(value);
      if (
        answers.length > 20 ||
        answers.some((answer) => answer.length > 2_000)
      )
        return null;
      parts.push({ answers });
      answers = null;
      value = "";
    } else if (char === "|" && answers) {
      answers.push(value);
      value = "";
    } else {
      value += char;
    }
  }
  if (answers) return null;
  if (value) parts.push(value);
  return parts;
}

export function distributeBlankPoints(slots: Blanks["slots"], total: number) {
  if (!slots.length) return [];
  const base = Math.floor(total / slots.length);
  return slots.map((slot, index) => ({
    ...slot,
    points: base + Number(index < total % slots.length),
  }));
}

export function applyBlankSource(
  question: Blanks,
  source: string,
  createId: () => string,
  slotLabel: (position: number) => string,
): Omit<Blanks, "points"> {
  const parts = readSource(source);
  const key = question.key ?? {
    accepted: {},
    choices: [],
    caseSensitive: true,
  };
  const entries = parts?.filter(
    (part): part is { answers: string[] } => typeof part !== "string",
  );
  if (
    !parts ||
    !entries ||
    entries.length > 40 ||
    parts.some((part) => typeof part === "string" && /\{\{\d+\}\}/u.test(part))
  ) {
    return {
      prompt: question.prompt,
      slots: question.slots,
      key: { ...key, blankDraft: source },
    };
  }

  const signature = (answers: string[]) =>
    JSON.stringify(answers.map((answer) => answer.normalize("NFC").trim()));
  const old = [...question.slots];
  const matched = entries.map(({ answers }) => {
    const index = old.findIndex(
      (slot) => signature(key.accepted[slot.id] ?? [""]) === signature(answers),
    );
    return index < 0 ? undefined : old.splice(index, 1)[0];
  });

  const accepted: Record<string, string[]> = {};
  let slots = entries.map(({ answers }, index) => {
    const slot = matched[index] ??
      old.shift() ?? {
        id: createId(),
        label: slotLabel(index + 1),
        row: 1,
        column: 1,
        points: 0,
      };
    accepted[slot.id] = answers;
    return slot;
  });
  if (slots.length !== question.slots.length)
    slots = distributeBlankPoints(slots, question.points);

  let index = 0;
  return {
    prompt: parts
      .map((part) => (typeof part === "string" ? part : `{{${++index}}}`))
      .join(""),
    slots,
    key: { choices: [], accepted, caseSensitive: key.caseSensitive },
  };
}

export function escapeBlankSelection(value: string) {
  return escapeAnswer(value);
}
