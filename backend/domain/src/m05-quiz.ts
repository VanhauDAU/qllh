import { z } from "zod";
import { MAX_SCORE_CEILING } from "./m05-grade";
import { quizTableProblems, quizTableSchema } from "./m05-quiz-table";

export const quizKinds = [
  "TRUE_FALSE",
  "SINGLE",
  "MULTIPLE",
  "BLANKS",
  "TABLE",
  "SHORT",
  "REWRITE",
  "ESSAY",
] as const;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
const text = (max: number) => z.string().max(max);
const cents = z
  .number()
  .int()
  .min(0)
  .max(MAX_SCORE_CEILING * 100);
const media = z.object({
  versionId: id,
  kind: z.enum(["IMAGE", "AUDIO"]),
  alt: text(300),
});
const group = z.object({
  id,
  title: text(300),
  passage: text(30_000),
  media: z.array(media).max(10),
});
const choice = z.object({ id, text: text(2_000) });
const slot = z.object({
  id,
  label: text(300),
  points: cents,
  row: z.number().int().min(1).max(20),
  column: z.number().int().min(1).max(10),
});
const quizExplanation = z.object({
  text: text(2_000),
  answers: z
    .array(
      z.object({
        target: id,
        answer: text(2_000).optional(),
        text: text(2_000),
      }),
    )
    .max(800),
});

const question = z.object({
  id,
  kind: z.enum(quizKinds),
  prompt: text(30_000),
  points: cents,
  groupId: id.nullable(),
  media: z.array(media).max(10),
  choices: z.array(choice).max(12),
  slots: z.array(slot).max(40),
  table: quizTableSchema.optional(),
  wordBank: z.array(text(2_000)).max(80).optional(),
  explanation: quizExplanation.optional(),
  key: z
    .object({
      choices: z.array(id).max(12),
      accepted: z
        .record(id, z.array(text(2_000)).max(20))
        .refine((value) => Object.keys(value).length <= 40),
      caseSensitive: z.boolean(),
      blankDraft: text(30_000).optional(),
    })
    .nullable(),
});

export const quizAssessmentSchema = z.object({
  attempts: z.number().int().min(1).max(20).nullable().default(null),
  result: z.enum(["LAST", "HIGHEST", "FIRST"]),
  layout: z.enum(["ALL", "ONE"]),
  minutes: z.number().int().min(1).max(480).nullable(),
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  trackTabSwitches: z.boolean(),
  fullscreen: z.boolean().optional(),
});
export type QuizAssessment = z.infer<typeof quizAssessmentSchema>;
export const defaultQuizAssessment: QuizAssessment = {
  attempts: null,
  result: "LAST",
  layout: "ALL",
  minutes: null,
  shuffleQuestions: false,
  shuffleOptions: false,
  trackTabSwitches: false,
};

/**
 * Khi nào học viên được xem kết quả từng câu (đúng/sai, điểm) và đáp án, lời giải
 * của lượt đã được trả điểm. RETURNED: ngay khi có kết quả; FINISHED: khi không
 * còn lượt làm (hoặc bài đã đóng/hết hạn của học viên); CLOSED: khi bài đóng hoặc
 * mọi học viên hết hạn; NEVER: không hiện đáp án. Không cấu hình = quy tắc cũ.
 */
export const quizRevealTimes = [
  "RETURNED",
  "FINISHED",
  "CLOSED",
  "NEVER",
] as const;
export const quizRevealSchema = z.object({
  marks: z.enum(["RETURNED", "FINISHED", "CLOSED"]),
  answers: z.enum(quizRevealTimes),
});
export type QuizReveal = z.infer<typeof quizRevealSchema>;
export const defaultQuizReveal: QuizReveal = {
  marks: "RETURNED",
  answers: "FINISHED",
};
/** Đề cũ chưa có cấu hình: kết quả và đáp án chỉ hiện khi bài kết thúc. */
export const legacyQuizReveal: QuizReveal = {
  marks: "CLOSED",
  answers: "CLOSED",
};

export const quizSchema = z.object({
  assessment: quizAssessmentSchema.optional(),
  reveal: quizRevealSchema.optional(),
  returnMode: z.enum(["TEACHER", "AUTO"]),
  groups: z.array(group).max(40),
  questions: z.array(question).max(100),
});
export const quizAnswersSchema = z.record(
  id,
  z.object({
    choices: z.array(id).max(12).optional(),
    text: text(20_000).optional(),
    slots: z.record(id, text(2_000)).optional(),
  }),
);
export const quizMarksSchema = z.record(
  id,
  z.object({
    points: cents,
    feedback: text(10_000),
    reason: text(2_000),
  }),
);
export type Quiz = z.infer<typeof quizSchema>;
export type QuizQuestion = Quiz["questions"][number];
export type QuizAnswers = z.infer<typeof quizAnswersSchema>;
export type QuizMarks = z.infer<typeof quizMarksSchema>;
export const emptyQuiz: Quiz = {
  returnMode: "TEACHER",
  reveal: defaultQuizReveal,
  groups: [],
  questions: [],
};
export const choiceQuestion = (kind: QuizQuestion["kind"]) =>
  kind === "TRUE_FALSE" || kind === "SINGLE" || kind === "MULTIPLE";
export const slotQuestion = (kind: QuizQuestion["kind"]) =>
  kind === "BLANKS" || kind === "TABLE";

export function quizPublic(quiz: Quiz) {
  return {
    returnMode: quiz.returnMode,
    ...(quiz.assessment ? { assessment: quiz.assessment } : {}),
    ...(quiz.reveal ? { reveal: quiz.reveal } : {}),
    groups: quiz.groups,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      kind: q.kind,
      prompt: q.prompt,
      points: q.points,
      groupId: q.groupId,
      media: q.media,
      choices: q.choices,
      slots: q.slots,
      ...(q.kind === "TABLE" && q.table ? { table: q.table } : {}),
      ...(q.kind === "BLANKS" && q.wordBank ? { wordBank: q.wordBank } : {}),
    })),
  };
}
export type PublicQuiz = ReturnType<typeof quizPublic>;

/**
 * Thứ tự hiển thị chung cho trình soạn, màn làm bài và màn chấm: câu thuộc một
 * nhóm (đoạn văn/bài nghe) đứng liền nhau tại vị trí câu đầu tiên của nhóm, câu
 * độc lập giữ nguyên chỗ. Nhờ vậy "Câu 2" của giáo viên cũng là "Câu 2" của học
 * viên (khi không trộn câu).
 */
export function quizSections<
  Q extends { id: string; groupId: string | null },
  G extends { id: string },
>(quiz: {
  groups: readonly G[];
  questions: readonly Q[];
}): Array<{ group: G | null; questions: Q[] }> {
  const sections: Array<{ group: G | null; questions: Q[] }> = [];
  const byGroup = new Map<string, { group: G; questions: Q[] }>();
  for (const question of quiz.questions) {
    const group =
      question.groupId === null
        ? undefined
        : quiz.groups.find(({ id }) => id === question.groupId);
    if (!group) {
      sections.push({ group: null, questions: [question] });
      continue;
    }
    let section = byGroup.get(group.id);
    if (!section) {
      section = { group, questions: [] };
      byGroup.set(group.id, section);
      sections.push(section);
    }
    section.questions.push(question);
  }
  return sections;
}

/** Danh sách câu theo đúng thứ tự hiển thị (xem `quizSections`). */
export const quizQuestionOrder = <
  Q extends { id: string; groupId: string | null },
>(quiz: {
  groups: readonly { id: string }[];
  questions: readonly Q[];
}) => quizSections(quiz).flatMap(({ questions }) => questions);

/**
 * Dấu nhận diện câu trùng: cùng dạng, cùng nội dung, cùng phương án và đáp án
 * (bỏ qua khác biệt khoảng trắng, chữ hoa/thường).
 */
export function quizQuestionSignature(
  q: Pick<QuizQuestion, "kind" | "prompt" | "choices" | "key">,
) {
  const norm = (value: string) =>
    value.normalize("NFC").replace(/\s+/gu, " ").trim().toLowerCase();
  return JSON.stringify([
    q.kind,
    norm(q.prompt),
    q.choices.map(({ text }) => norm(text)),
    q.key
      ? Object.values(q.key.accepted).map((values) => values.map(norm))
      : null,
  ]);
}

export const quizTotal = (quiz: Quiz) =>
  quiz.questions.reduce((sum, q) => sum + q.points, 0);
export const quizMedia = (quiz: Quiz) =>
  [...quiz.groups, ...quiz.questions].flatMap((part) => part.media);

const unique = (values: readonly string[]) =>
  new Set(values).size === values.length;
const normalize = (value: string, caseSensitive: boolean) => {
  const normalized = value.normalize("NFC").replace(/\s+/gu, " ").trim();
  return caseSensitive ? normalized : normalized.toLowerCase();
};

export function quizWordBank(question: { wordBank?: string[] }) {
  return [
    ...new Set(question.wordBank?.map((word) => word.trim()).filter(Boolean)),
  ];
}

export function blankWordBankIncomplete(q: QuizQuestion) {
  const bank = quizWordBank(q);
  if (q.kind !== "BLANKS" || !bank.length || !q.key) return false;
  const sensitive = q.key.caseSensitive;
  const words = new Set(bank.map((word) => normalize(word, sensitive)));
  return q.slots.some(
    ({ id }) =>
      !q.key?.accepted[id]?.some((answer) =>
        words.has(normalize(answer, sensitive)),
      ),
  );
}

export function quizQuestionProblems(q: QuizQuestion): string[] {
  const errors: string[] = [];
  if (!q.prompt.trim() || q.points < 1) errors.push("QUESTION");
  if (
    q.kind === "BLANKS" &&
    (q.key?.blankDraft !== undefined || blankWordBankIncomplete(q))
  )
    errors.push("KEY");
  if (choiceQuestion(q.kind)) {
    const options =
      q.kind === "TRUE_FALSE"
        ? ["TRUE", "FALSE"]
        : q.choices.map(({ id }) => id);
    const selected = q.key?.choices ?? [];
    if (
      options.length < 2 ||
      !unique(options) ||
      (q.kind !== "TRUE_FALSE" && q.choices.some((c) => !c.text.trim()))
    )
      errors.push("CHOICES");
    if (
      !unique(selected) ||
      selected.some((id) => !options.includes(id)) ||
      (q.kind === "MULTIPLE" ? selected.length < 2 : selected.length !== 1)
    )
      errors.push("KEY");
  } else if (slotQuestion(q.kind)) {
    if (
      !q.slots.length ||
      !unique(q.slots.map(({ id }) => id)) ||
      q.slots.some((s) => !s.label.trim() || s.points < 1) ||
      q.slots.reduce((sum, s) => sum + s.points, 0) !== q.points ||
      (q.kind === "TABLE" && quizTableProblems(q).length > 0)
    )
      errors.push("SLOTS");
    if (
      q.slots.some(
        ({ id }) =>
          !q.key?.accepted[id]?.length ||
          q.key.accepted[id]!.some((v) => !v.trim()),
      )
    )
      errors.push("KEY");
  } else if (
    q.kind === "ESSAY"
      ? q.key !== null
      : q.key !== null &&
        (!q.key.accepted.text?.length ||
          q.key.accepted.text.some((v) => !v.trim()))
  ) {
    errors.push("KEY");
  }
  return errors;
}

export function quizProblems(quiz: Quiz, maxScore: number) {
  const errors: string[] = [];
  const groupIds = quiz.groups.map(({ id }) => id);
  if (
    !quiz.questions.length ||
    !unique(quiz.questions.map(({ id }) => id)) ||
    !unique(groupIds)
  )
    errors.push("IDENTITY");
  if (quizTotal(quiz) > maxScore * 100) errors.push("TOTAL");
  if (
    quiz.groups.some(
      (g) => !g.title.trim() || (!g.passage.trim() && !g.media.length),
    )
  )
    errors.push("GROUP");
  if (
    quiz.questions.some(
      (q) => q.groupId !== null && !groupIds.includes(q.groupId),
    )
  )
    errors.push("GROUP");
  if (quizMedia(quiz).some((m) => m.kind === "IMAGE" && !m.alt.trim()))
    errors.push("MEDIA");
  return [
    ...new Set([...errors, ...quiz.questions.flatMap(quizQuestionProblems)]),
  ];
}

export function quizTextLength(quiz: Quiz) {
  return (
    quiz.groups.reduce((n, g) => n + g.title.length + g.passage.length, 0) +
    quiz.questions.reduce(
      (n, q) =>
        n +
        q.prompt.length +
        (q.wordBank?.reduce((sum, word) => sum + word.length, 0) ?? 0) +
        (q.explanation?.text.length ?? 0) +
        (q.explanation?.answers.reduce(
          (sum, answer) =>
            sum + answer.text.length + (answer.answer?.length ?? 0),
          0,
        ) ?? 0) +
        Object.values(q.key?.accepted ?? {})
          .flat()
          .reduce((m, a) => m + a.length, 0) +
        q.choices.reduce((m, c) => m + c.text.length, 0) +
        q.slots.reduce((m, s) => m + s.label.length, 0) +
        (q.table
          ? q.table.cells.reduce((sum, cell) => sum + cell.text.length, 0) +
            [...q.table.rowLabels, ...q.table.columnLabels].reduce(
              (sum, label) => sum + label.length,
              0,
            )
          : 0),
      0,
    ) +
    quizMedia(quiz).reduce((n, m) => n + m.alt.length, 0)
  );
}

export function quizAnswerLength(answers: QuizAnswers) {
  return Object.values(answers).reduce(
    (n, a) =>
      n +
      (a.text?.length ?? 0) +
      Object.values(a.slots ?? {}).reduce((m, s) => m + s.length, 0),
    0,
  );
}

export function compatibleQuizAnswers(
  quiz: PublicQuiz,
  answers: QuizAnswers,
): QuizAnswers {
  const result: QuizAnswers = {};
  for (const q of quiz.questions) {
    if (!Object.hasOwn(answers, q.id)) continue;
    const value = answers[q.id]!;
    if (choiceQuestion(q.kind)) {
      const options =
        q.kind === "TRUE_FALSE"
          ? ["TRUE", "FALSE"]
          : q.choices.map(({ id }) => id);
      const choices = [...new Set(value.choices ?? [])].filter((id) =>
        options.includes(id),
      );
      result[q.id] = {
        choices: q.kind === "MULTIPLE" ? choices : choices.slice(0, 1),
      };
    } else if (slotQuestion(q.kind)) {
      const bank = q.kind === "BLANKS" ? quizWordBank(q) : [];
      result[q.id] = {
        slots: Object.fromEntries(
          q.slots
            .filter(
              ({ id }) =>
                Object.hasOwn(value.slots ?? {}, id) &&
                (!bank.length ||
                  value.slots?.[id] === "" ||
                  bank.includes(value.slots![id]!)),
            )
            .map(({ id }) => [id, value.slots![id]!]),
        ),
      };
    } else {
      result[q.id] = { text: value.text ?? "" };
    }
  }
  return result;
}

export function quizUnanswered(
  q: PublicQuiz["questions"][number],
  answer?: QuizAnswers[string],
) {
  if (choiceQuestion(q.kind)) return answer?.choices?.length ? [] : [q.id];
  if (slotQuestion(q.kind))
    return q.slots
      .filter(({ id }) => !answer?.slots?.[id]?.trim())
      .map(({ id }) => id);
  return answer?.text?.trim() ? [] : [q.id];
}

export function scoreQuiz(quiz: Quiz, answers: QuizAnswers) {
  return Object.fromEntries(
    quiz.questions.map((q) => {
      const answer = Object.hasOwn(answers, q.id) ? answers[q.id] : undefined;
      const unanswered = quizUnanswered(q, answer);
      if (unanswered.length === (slotQuestion(q.kind) ? q.slots.length : 1))
        return [q.id, 0];
      if (!q.key) return [q.id, null];
      if (choiceQuestion(q.kind)) {
        const selected = answer?.choices ?? [];
        return [
          q.id,
          selected.length === q.key.choices.length &&
          unique(selected) &&
          selected.every((value) => q.key?.choices.includes(value))
            ? q.points
            : 0,
        ];
      }
      const matches = (id: string, value: string | undefined) => {
        if (!value?.trim()) return false;
        const sensitive = q.key!.caseSensitive;
        return q.key!.accepted[id]?.some(
          (expected) =>
            normalize(value, sensitive) === normalize(expected, sensitive),
        );
      };
      return [
        q.id,
        slotQuestion(q.kind)
          ? q.slots.reduce(
              (sum, { id, points }) =>
                sum + (matches(id, answer?.slots?.[id]) ? points : 0),
              0,
            )
          : matches("text", answer?.text)
            ? q.points
            : 0,
      ];
    }),
  ) as Record<string, number | null>;
}
