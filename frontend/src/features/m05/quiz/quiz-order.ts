import { quizSections, type PublicQuiz } from "@qllh/domain";

function shuffle<T>(items: readonly T[], seed: string): T[] {
  let state = 2166136261;
  for (const char of seed)
    state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const other = (state >>> 0) % (index + 1);
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
}

export function orderQuiz(quiz: PublicQuiz, attemptId: string): PublicQuiz {
  const settings = quiz.assessment;
  if (!settings) return quiz;
  // Trộn theo khối: câu của cùng một đoạn văn/bài nghe luôn đi cùng nhau.
  const sections = quizSections(quiz);
  const questions = settings.shuffleQuestions
    ? shuffle(sections, `${attemptId}:questions`).flatMap(
        ({ group, questions: items }) =>
          group ? shuffle(items, `${attemptId}:${group.id}`) : items,
      )
    : sections.flatMap(({ questions: items }) => items);
  return {
    ...quiz,
    questions: settings.shuffleOptions
      ? questions.map((q) => ({
          ...q,
          choices: shuffle(q.choices, `${attemptId}:${q.id}`),
        }))
      : questions,
  };
}
