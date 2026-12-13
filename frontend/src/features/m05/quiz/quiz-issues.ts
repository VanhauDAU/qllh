import {
  blankWordBankIncomplete,
  choiceQuestion,
  quizQuestionOrder,
  quizQuestionProblems,
  quizTextLength,
  quizTableProblems,
  quizTotal,
  slotQuestion,
  type Quiz,
  type QuizQuestion,
} from "@qllh/domain";
import type { AssignmentFileView } from "../assignments/types";

type Code = keyof (typeof messages)["vi"];
export type QuizIssue = {
  code: Code;
  target?: {
    kind: "question" | "group";
    id: string;
    number: number;
  };
  detail?: string;
};
type Target = NonNullable<QuizIssue["target"]>;
const messages = {
  vi: {
    prompt: "Nhập nội dung câu hỏi.",
    points: "Điểm câu hỏi phải lớn hơn 0.",
    choices: "Cần ít nhất hai phương án trả lời.",
    option: "Chưa nhập nội dung phương án",
    single: "Chọn đúng một đáp án.",
    multi: "Chọn ít nhất hai đáp án đúng.",
    slots: "Thêm ít nhất một ô trống.",
    bracket: "Sửa ngoặc vuông và đáp án trong đoạn văn.",
    answer: "Chưa có đáp án cho",
    slotPoints: "Điểm phải lớn hơn 0 ở",
    slotName: "Chưa có tên cho",
    tablePosition: "Kiểm tra ô trùng hoặc nằm ngoài bảng tại",
    slotPlacement:
      "Các ô phải ở vị trí khác nhau và tổng điểm ô phải bằng điểm câu.",
    textKey: "Nhập đáp án chấp nhận hoặc chọn chấm tay.",
    bank: "Thêm ít nhất một đáp án đúng cho mỗi ô vào ngân hàng từ.",
    image: "Nhập mô tả cho ảnh",
    media: "Gắn tệp ảnh hoặc âm thanh đúng loại, đã sẵn sàng",
    groupTitle: "Nhập tên nhóm.",
    groupContent: "Thêm đoạn văn hoặc tệp nghe cho nhóm.",
    groupRef: "Chọn lại nhóm hoặc bỏ gán nhóm của câu này.",
    noQuestions: "Thêm ít nhất một câu hỏi.",
    total: "Tổng điểm đề vượt mức cho phép",
    length: "Đề và nội dung câu hỏi vượt số ký tự cho phép",
    identity: "Có mã câu hỏi hoặc nhóm bị trùng.",
    structure: "Kiểm tra lại loại câu và cấu trúc đáp án.",
  },
  en: {
    prompt: "Enter the question prompt.",
    points: "Question points must be greater than zero.",
    choices: "Add at least two options.",
    option: "Enter text for option",
    single: "Select exactly one correct answer.",
    multi: "Select at least two correct answers.",
    slots: "Add at least one blank.",
    bracket: "Check the brackets and answers in the passage.",
    answer: "Enter an accepted answer for",
    slotPoints: "Set positive points for",
    slotName: "Enter a label for",
    tablePosition: "Check the overlapping or out-of-bounds cell at",
    slotPlacement:
      "Each cell needs a unique position, and cell points must add up to the question points.",
    textKey: "Enter an accepted answer or choose manual grading.",
    bank: "Include at least one accepted answer for each blank in the word bank.",
    image: "Enter a description for image",
    media: "Attach a ready image or audio file of the correct type",
    groupTitle: "Enter a group title.",
    groupContent: "Add a passage or audio to the group.",
    groupRef: "Select an existing group or remove the group assignment.",
    noQuestions: "Add at least one question.",
    total: "The quiz exceeds the maximum score",
    length: "The assignment and questions exceed the character limit",
    identity: "A question or group ID is duplicated.",
    structure: "Check the question type and answer structure.",
  },
  "zh-CN": {
    prompt: "请输入题干。",
    points: "题目分值必须大于 0。",
    choices: "至少添加两个选项。",
    option: "请填写选项",
    single: "请选择一个正确答案。",
    multi: "至少选择两个正确答案。",
    slots: "至少添加一个填空。",
    bracket: "请检查短文中的方括号和答案。",
    answer: "请填写可接受答案",
    slotPoints: "分值必须大于 0",
    slotName: "请填写名称",
    tablePosition: "请检查重复或越界的单元格",
    slotPlacement: "单元格位置不得重复，且各空分值之和必须等于本题分值。",
    textKey: "请输入可接受答案或选择人工评分。",
    bank: "词库中每空至少要有一个正确答案。",
    image: "请填写图片说明",
    media: "请添加已就绪且类型正确的图片或音频",
    groupTitle: "请填写题组标题。",
    groupContent: "请为题组添加短文或音频。",
    groupRef: "请选择现有题组，或取消题组关联。",
    noQuestions: "至少添加一道题。",
    total: "测验总分超过限制",
    length: "作业和题目内容超过字符数上限",
    identity: "题目或题组编号重复。",
    structure: "请检查题型和答案结构。",
  },
} as const;

export function quizIssueText(
  issue: QuizIssue,
  locale: string,
  blankLabel: string,
) {
  const message = (messages[locale as keyof typeof messages] ?? messages.vi)[
    issue.code
  ];
  const slotDetail =
    issue.code === "answer" ||
    issue.code === "slotPoints" ||
    issue.code === "slotName";
  return issue.detail
    ? `${message} ${slotDetail ? `${blankLabel} ` : ""}${issue.detail}.`
    : message;
}

function mediaIssues(
  media: QuizQuestion["media"],
  files: AssignmentFileView[],
  target: Target,
): QuizIssue[] {
  return media.flatMap((item): QuizIssue[] => {
    const file = files.find(({ versionId }) => versionId === item.versionId);
    const detail = file?.name;
    const valid =
      file?.fileState === "READY" &&
      file.version.group === item.kind &&
      file.bytes !== null &&
      file.bytes <= (item.kind === "IMAGE" ? 20_000_000 : 50_000_000);
    return [
      ...(!valid ? [{ target, code: "media" as const, detail }] : []),
      ...(item.kind === "IMAGE" && !item.alt.trim()
        ? [{ target, code: "image" as const, detail }]
        : []),
    ];
  });
}

export function quizEditorIssues(
  quiz: Quiz,
  files: AssignmentFileView[],
  limits: { maxScore: number; maxBodyChars: number },
  body: string,
): QuizIssue[] {
  const issues: QuizIssue[] = [];
  const groupIds = new Set(quiz.groups.map(({ id }) => id));
  if (!quiz.questions.length) issues.push({ code: "noQuestions" });
  if (quizTotal(quiz) > limits.maxScore * 100)
    issues.push({ code: "total", detail: String(limits.maxScore) });
  if (body.length + quizTextLength(quiz) > limits.maxBodyChars)
    issues.push({ code: "length", detail: String(limits.maxBodyChars) });
  if (
    new Set(quiz.questions.map(({ id }) => id)).size !==
      quiz.questions.length ||
    groupIds.size !== quiz.groups.length
  )
    issues.push({ code: "identity" });

  quiz.groups.forEach((group, index) => {
    const target: Target = {
      kind: "group",
      id: group.id,
      number: index + 1,
    };
    if (!group.title.trim()) issues.push({ target, code: "groupTitle" });
    if (!group.passage.trim() && !group.media.length)
      issues.push({ target, code: "groupContent" });
    issues.push(...mediaIssues(group.media, files, target));
  });

  quizQuestionOrder(quiz).forEach((q, index) => {
    const target: Target = {
      kind: "question",
      id: q.id,
      number: index + 1,
    };
    function add(code: Code, detail?: string) {
      issues.push({ target, code, detail });
    }
    const previous = issues.length;
    const problem = quizQuestionProblems(q);
    if (!q.prompt.trim()) add("prompt");
    if (q.points < 1) add("points");
    if (q.groupId !== null && !groupIds.has(q.groupId)) add("groupRef");
    if (choiceQuestion(q.kind)) {
      if (q.kind !== "TRUE_FALSE") {
        if (q.choices.length < 2) add("choices");
        q.choices.forEach(({ text }, option) => {
          if (!text.trim()) add("option", String.fromCharCode(65 + option));
        });
      }
      if (problem.includes("KEY"))
        add(q.kind === "MULTIPLE" ? "multi" : "single");
    } else if (slotQuestion(q.kind)) {
      if (q.key?.blankDraft !== undefined) add("bracket");
      if (!q.slots.length) add("slots");
      q.slots.forEach(({ id, label, points }, slot) => {
        const number = String(slot + 1);
        if (!label.trim()) add("slotName", number);
        if (points < 1) add("slotPoints", number);
        if (
          !q.key?.accepted[id]?.length ||
          q.key.accepted[id]!.some((answer) => !answer.trim())
        )
          add("answer", number);
      });
      if (
        q.slots.length &&
        (q.slots.reduce((total, s) => total + s.points, 0) !== q.points ||
          (q.kind === "TABLE" &&
            new Set(q.slots.map((s) => `${s.row}:${s.column}`)).size !==
              q.slots.length))
      )
        add("slotPlacement");
      if (q.kind === "TABLE") {
        for (const { row, column } of quizTableProblems(q))
          add("tablePosition", `${row} × ${column}`);
      }
      if (blankWordBankIncomplete(q)) add("bank");
    } else if (problem.includes("KEY") && q.kind !== "ESSAY") add("textKey");
    if (problem.length && issues.length === previous) add("structure");
    issues.push(...mediaIssues(q.media, files, target));
  });
  return issues;
}
