import type { Locale, QuizQuestion } from "@qllh/domain";

/** Dạng câu nhập được bằng Excel. Bảng điền (TABLE) chỉ soạn trong ứng dụng. */
export const importKinds = [
  "SINGLE",
  "MULTIPLE",
  "TRUE_FALSE",
  "BLANKS",
  "SHORT",
  "REWRITE",
  "ESSAY",
] as const satisfies readonly QuizQuestion["kind"][];
export type ImportKind = (typeof importKinds)[number];

export const optionLetters = ["A", "B", "C", "D", "E", "F"] as const;

type Copy = {
  sheets: {
    questions: string;
    passages: string;
    guide: string;
    example: string;
  };
  questionHeaders: string[];
  questionHint: string[];
  passageHeaders: string[];
  passageHint: string[];
  kinds: Record<ImportKind, string>;
  yes: string;
  no: string;
  guide: { title: string; intro: string; steps: Array<[string, string]> };
  example: { questions: string[][]; passages: string[][] };
};

const vi: Copy = {
  sheets: {
    questions: "Câu hỏi",
    passages: "Đoạn văn",
    guide: "Hướng dẫn",
    example: "Ví dụ",
  },
  questionHeaders: [
    "Dạng câu",
    "Câu hỏi",
    "Điểm",
    "Phương án A",
    "Phương án B",
    "Phương án C",
    "Phương án D",
    "Phương án E",
    "Phương án F",
    "Đáp án đúng",
    "Giải thích",
    "Đoạn văn",
    "Phân biệt hoa/thường",
    "Ngân hàng từ",
  ],
  questionHint: [
    "# Chọn trong danh sách",
    "Nội dung câu hỏi. Điền chỗ trống: ghi đáp án trong [ ], ví dụ 我[是]越南人。",
    "Ví dụ 1 hoặc 0,5",
    "Chỉ cho câu chọn đáp án",
    "",
    "",
    "",
    "",
    "",
    "A · A, C · Đúng/Sai · đáp án 1 | đáp án 2",
    "Không bắt buộc",
    "Mã ở trang Đoạn văn",
    "Để trống = Có",
    "từ 1 | từ 2",
  ],
  passageHeaders: ["Mã", "Tiêu đề", "Nội dung"],
  passageHint: [
    "# Ví dụ DV1",
    "Hiện trên khung đoạn văn",
    "Đoạn đọc hoặc hướng dẫn nghe. Âm thanh gắn trong ứng dụng sau khi nhập.",
  ],
  kinds: {
    SINGLE: "Một đáp án",
    MULTIPLE: "Nhiều đáp án",
    TRUE_FALSE: "Đúng/Sai",
    BLANKS: "Điền chỗ trống",
    SHORT: "Trả lời ngắn",
    REWRITE: "Viết lại câu",
    ESSAY: "Tự luận",
  },
  yes: "Có",
  no: "Không",
  guide: {
    title: "Nhập câu hỏi từ Excel",
    intro:
      "Mỗi câu hỏi nằm trên một dòng của trang “Câu hỏi”, bắt đầu từ dòng 3. Dòng 2 là gợi ý, giữ nguyên hoặc xóa đều được. Trang “Ví dụ” có mẫu đủ các dạng câu để sao chép.",
    steps: [
      ["Dạng câu", "Chọn từ danh sách ở cột Dạng câu."],
      [
        "Điểm",
        "Số dương, tối đa 2 chữ số thập phân, ví dụ 1 hoặc 0,5. Tổng điểm phải nằm trong thang điểm của bài.",
      ],
      [
        "Một đáp án",
        "Điền từ 2 phương án ở cột Phương án A–F. Đáp án đúng là một chữ cái, ví dụ B.",
      ],
      [
        "Nhiều đáp án",
        "Điền từ 2 phương án. Đáp án đúng gồm từ 2 chữ cái, ví dụ A, C. Học viên chọn đúng và đủ mới được điểm.",
      ],
      ["Đúng/Sai", "Không điền phương án. Đáp án đúng ghi Đúng hoặc Sai."],
      [
        "Điền chỗ trống",
        "Ghi đáp án trong ngoặc vuông ngay trong câu hỏi: 我[是]越南人。 Nhiều cách đúng ngăn bằng |, ví dụ [学|学习]. Điểm câu chia đều cho các ô. Cột Ngân hàng từ (không bắt buộc) liệt kê các từ cho học viên chọn, ngăn bằng |.",
      ],
      [
        "Trả lời ngắn, Viết lại câu",
        "Đáp án đúng ghi các câu trả lời được chấp nhận, ngăn bằng |. Để trống nếu giáo viên chấm tay.",
      ],
      ["Tự luận", "Chỉ cần câu hỏi và điểm. Giáo viên chấm tay."],
      [
        "Phân biệt hoa/thường",
        "Dùng cho câu tự chấm có gõ chữ. Để trống là Có. Chọn Không để chấp nhận cả chữ hoa lẫn chữ thường.",
      ],
      [
        "Đoạn văn, bài nghe",
        "Khai báo ở trang “Đoạn văn” (Mã, Tiêu đề, Nội dung). Ghi Mã vào cột Đoạn văn của các câu dùng chung đoạn đó.",
      ],
      [
        "Thêm trong ứng dụng",
        "Dạng Điền vào bảng, hình ảnh và âm thanh được thêm trong ứng dụng sau khi nhập.",
      ],
      [
        "Giới hạn",
        "Tệp .xlsx tối đa 50 MB, 100 câu, 40 đoạn văn. Không dùng công thức, macro, gộp ô hay liên kết. Dòng có ô đầu bắt đầu bằng # được bỏ qua.",
      ],
      [
        "Sau khi tải lên",
        "QLLH hiện bản xem trước và báo lỗi theo trang, dòng, cột. Câu hỏi được thêm vào cuối bản nháp.",
      ],
    ],
  },
  example: {
    questions: [
      [
        "Một đáp án",
        "“你好” có nghĩa là gì?",
        "1",
        "Xin chào",
        "Tạm biệt",
        "Cảm ơn",
        "Xin lỗi",
        "",
        "",
        "A",
        "你好 = xin chào.",
        "",
        "",
        "",
      ],
      [
        "Đúng/Sai",
        "小明是中国人。",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "Sai",
        "小明是越南人。",
        "DV1",
        "",
        "",
      ],
      [
        "Nhiều đáp án",
        "Những thông tin nào đúng về 小明?",
        "2",
        "20 tuổi",
        "Học ở Hà Nội",
        "Học tiếng Anh",
        "",
        "",
        "",
        "A, B",
        "",
        "DV1",
        "",
        "",
      ],
      [
        "Điền chỗ trống",
        "我[是]越南人。我[学|学习]汉语。",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "是 | 学 | 去",
      ],
      [
        "Trả lời ngắn",
        "Viết pinyin của 谢谢",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "xièxie | xiexie",
        "",
        "",
        "Không",
        "",
      ],
      [
        "Viết lại câu",
        "Viết lại câu 我是学生 thành câu phủ định",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "我不是学生。",
        "",
        "",
        "",
        "",
      ],
      [
        "Tự luận",
        "Giới thiệu bản thân bằng tiếng Trung (3–5 câu).",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
      ],
    ],
    passages: [
      ["DV1", "Đọc đoạn văn", "小明是越南人。他今年二十岁。他在河内学习汉语。"],
    ],
  },
};

const en: Copy = {
  sheets: {
    questions: "Questions",
    passages: "Passages",
    guide: "Guide",
    example: "Example",
  },
  questionHeaders: [
    "Type",
    "Question",
    "Points",
    "Option A",
    "Option B",
    "Option C",
    "Option D",
    "Option E",
    "Option F",
    "Correct answer",
    "Explanation",
    "Passage",
    "Case sensitive",
    "Word bank",
  ],
  questionHint: [
    "# Pick from the list",
    "Question text. Fill in blanks: put answers in [ ], e.g. I [am] a student.",
    "e.g. 1 or 0.5",
    "Choice questions only",
    "",
    "",
    "",
    "",
    "",
    "A · A, C · True/False · answer 1 | answer 2",
    "Optional",
    "Code from the Passages sheet",
    "Empty = Yes",
    "word 1 | word 2",
  ],
  passageHeaders: ["Code", "Title", "Content"],
  passageHint: [
    "# e.g. P1",
    "Shown above the passage",
    "Reading passage or listening instructions. Attach audio in the app after import.",
  ],
  kinds: {
    SINGLE: "Single choice",
    MULTIPLE: "Multiple choice",
    TRUE_FALSE: "True/False",
    BLANKS: "Fill in blanks",
    SHORT: "Short answer",
    REWRITE: "Rewrite",
    ESSAY: "Essay",
  },
  yes: "Yes",
  no: "No",
  guide: {
    title: "Import questions from Excel",
    intro:
      "Enter one question per row on the “Questions” sheet, starting at row 3. Row 2 holds hints; keep or delete it. The “Example” sheet shows every type and can be copied.",
    steps: [
      ["Type", "Pick from the list in the Type column."],
      [
        "Points",
        "A positive number with up to two decimals, e.g. 1 or 0.5. The total must fit the assignment's grading scale.",
      ],
      [
        "Single choice",
        "Fill at least two options in Option A–F. The correct answer is one letter, e.g. B.",
      ],
      [
        "Multiple choice",
        "Fill at least two options. The correct answer has two or more letters, e.g. A, C. Learners must choose exactly that set.",
      ],
      ["True/False", "Leave the options empty. Enter True or False."],
      [
        "Fill in blanks",
        "Write each answer in square brackets inside the question: I [am] a student. Separate alternatives with |, e.g. [study|learn]. Points are split evenly. The optional Word bank lists words to choose from, separated by |.",
      ],
      [
        "Short answer, Rewrite",
        "List accepted answers separated by |. Leave empty to grade by hand.",
      ],
      ["Essay", "Only the question and points are needed. Graded by hand."],
      [
        "Case sensitive",
        "For typed, auto-graded answers. Empty means Yes. Choose No to accept any letter case.",
      ],
      [
        "Passages, listening",
        "Define them on the “Passages” sheet (Code, Title, Content). Enter the code in the Passage column of every question that uses it.",
      ],
      [
        "Add in the app",
        "Table questions, images and audio are added in the app after import.",
      ],
      [
        "Limits",
        ".xlsx up to 50 MB, 100 questions, 40 passages. No formulas, macros, merged cells or links. Rows whose first cell starts with # are skipped.",
      ],
      [
        "After upload",
        "QLLH shows a preview and lists errors by sheet, row and column. Questions are appended to the draft.",
      ],
    ],
  },
  example: {
    questions: [
      [
        "Single choice",
        "What does “你好” mean?",
        "1",
        "Hello",
        "Goodbye",
        "Thank you",
        "Sorry",
        "",
        "",
        "A",
        "你好 = hello.",
        "",
        "",
        "",
      ],
      [
        "True/False",
        "小明是中国人。",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "False",
        "小明是越南人。",
        "P1",
        "",
        "",
      ],
      [
        "Multiple choice",
        "Which statements about 小明 are true?",
        "2",
        "He is 20",
        "He studies in Hanoi",
        "He studies English",
        "",
        "",
        "",
        "A, B",
        "",
        "P1",
        "",
        "",
      ],
      [
        "Fill in blanks",
        "我[是]越南人。我[学|学习]汉语。",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "是 | 学 | 去",
      ],
      [
        "Short answer",
        "Write the pinyin of 谢谢",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "xièxie | xiexie",
        "",
        "",
        "No",
        "",
      ],
      [
        "Rewrite",
        "Rewrite 我是学生 as a negative sentence",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "我不是学生。",
        "",
        "",
        "",
        "",
      ],
      [
        "Essay",
        "Introduce yourself in Chinese (3–5 sentences).",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
      ],
    ],
    passages: [
      [
        "P1",
        "Read the passage",
        "小明是越南人。他今年二十岁。他在河内学习汉语。",
      ],
    ],
  },
};

const zh: Copy = {
  sheets: {
    questions: "题目",
    passages: "阅读材料",
    guide: "说明",
    example: "示例",
  },
  questionHeaders: [
    "题型",
    "题干",
    "分值",
    "选项A",
    "选项B",
    "选项C",
    "选项D",
    "选项E",
    "选项F",
    "正确答案",
    "解析",
    "材料",
    "区分大小写",
    "词库",
  ],
  questionHint: [
    "# 从列表中选择",
    "题目内容。填空题：把答案写在 [ ] 中，例如 我[是]越南人。",
    "例如 1 或 0.5",
    "仅用于选择题",
    "",
    "",
    "",
    "",
    "",
    "A · A, C · 对/错 · 答案1 | 答案2",
    "可选",
    "阅读材料页的编号",
    "留空 = 是",
    "词1 | 词2",
  ],
  passageHeaders: ["编号", "标题", "内容"],
  passageHint: [
    "# 例如 M1",
    "显示在材料上方",
    "阅读材料或听力说明。音频在导入后于应用中添加。",
  ],
  kinds: {
    SINGLE: "单选",
    MULTIPLE: "多选",
    TRUE_FALSE: "判断",
    BLANKS: "填空",
    SHORT: "简答",
    REWRITE: "改写句子",
    ESSAY: "作文",
  },
  yes: "是",
  no: "否",
  guide: {
    title: "从 Excel 导入题目",
    intro:
      "在“题目”页每行填写一道题，从第 3 行开始。第 2 行是提示，可保留或删除。“示例”页包含所有题型，可直接复制。",
    steps: [
      ["题型", "在题型列的下拉列表中选择。"],
      ["分值", "正数，最多两位小数，例如 1 或 0.5。总分须在作业分制范围内。"],
      ["单选", "在选项A–F中至少填写两个选项。正确答案为一个字母，例如 B。"],
      [
        "多选",
        "至少填写两个选项。正确答案为两个或以上字母，例如 A, C。学员须全部选对才得分。",
      ],
      ["判断", "不填选项。正确答案填写 对 或 错。"],
      [
        "填空",
        "在题干中用方括号写出答案：我[是]越南人。多个可接受答案用 | 分隔，例如 [学|学习]。分值平均分配到各空。词库（可选）列出供选择的词，用 | 分隔。",
      ],
      ["简答、改写句子", "填写可接受的答案，用 | 分隔。留空则由老师批改。"],
      ["作文", "只需题干和分值，由老师批改。"],
      [
        "区分大小写",
        "用于自动评分的输入题。留空为“是”。选择“否”则不区分大小写。",
      ],
      [
        "阅读、听力材料",
        "在“阅读材料”页填写（编号、标题、内容），并在使用该材料的题目的“材料”列填写编号。",
      ],
      ["在应用中添加", "表格填空题、图片和音频请在导入后于应用中添加。"],
      [
        "限制",
        ".xlsx 文件最大 50 MB，最多 100 道题、40 份材料。不要使用公式、宏、合并单元格或链接。首格以 # 开头的行会被跳过。",
      ],
      [
        "上传之后",
        "QLLH 会显示预览，并按工作表、行、列列出错误。题目会追加到草稿末尾。",
      ],
    ],
  },
  example: {
    questions: [
      [
        "单选",
        "“你好”是什么意思？",
        "1",
        "Xin chào",
        "Tạm biệt",
        "Cảm ơn",
        "Xin lỗi",
        "",
        "",
        "A",
        "你好 = xin chào。",
        "",
        "",
        "",
      ],
      [
        "判断",
        "小明是中国人。",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "错",
        "小明是越南人。",
        "M1",
        "",
        "",
      ],
      [
        "多选",
        "关于小明，哪些说法正确？",
        "2",
        "二十岁",
        "在河内学习",
        "学习英语",
        "",
        "",
        "",
        "A, B",
        "",
        "M1",
        "",
        "",
      ],
      [
        "填空",
        "我[是]越南人。我[学|学习]汉语。",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "是 | 学 | 去",
      ],
      [
        "简答",
        "写出“谢谢”的拼音",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "xièxie | xiexie",
        "",
        "",
        "否",
        "",
      ],
      [
        "改写句子",
        "把“我是学生”改成否定句",
        "1",
        "",
        "",
        "",
        "",
        "",
        "",
        "我不是学生。",
        "",
        "",
        "",
        "",
      ],
      [
        "作文",
        "用中文介绍自己（3–5 句）。",
        "2",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
      ],
    ],
    passages: [
      ["M1", "阅读短文", "小明是越南人。他今年二十岁。他在河内学习汉语。"],
    ],
  },
};

export const workbookCopy: Record<Locale, Copy> = { vi, en, "zh-CN": zh };

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/gu, "d")
    .replace(/[\s/_-]+/gu, "")
    .toLowerCase();

/** Nhận nhãn dạng câu của mọi ngôn ngữ hoặc mã gốc (SINGLE, TRUE_FALSE…). */
export function readKind(value: string): QuizQuestion["kind"] | null {
  const folded = fold(value);
  if (!folded) return null;
  for (const kind of importKinds) {
    if (fold(kind) === folded) return kind;
    if (
      Object.values(workbookCopy).some(
        (copy) => fold(copy.kinds[kind]) === folded,
      )
    )
      return kind;
  }
  return fold("TABLE") === folded ? "TABLE" : null;
}

const trueWords = [
  "dung",
  "d",
  "true",
  "t",
  "yes",
  "y",
  "co",
  "c",
  "对",
  "正确",
  "是",
  "√",
];
const falseWords = [
  "sai",
  "s",
  "false",
  "f",
  "no",
  "n",
  "khong",
  "k",
  "错",
  "错误",
  "否",
  "×",
];

/** Đúng/Sai, Có/Không… của mọi ngôn ngữ. */
export function readBoolean(value: string): boolean | null {
  const folded = fold(value);
  if (trueWords.includes(folded)) return true;
  if (falseWords.includes(folded)) return false;
  return null;
}

/** Các mục ở trang "Cài đặt". Ô Giá trị để trống thì giữ nguyên cài đặt trong ứng dụng. */
export const settingKeys = [
  "title",
  "instructions",
  "attempts",
  "minutes",
  "result",
  "layout",
  "shuffleQuestions",
  "shuffleOptions",
  "trackTabSwitches",
  "fullscreen",
  "returnMode",
] as const;
export type SettingKey = (typeof settingKeys)[number];

type SettingsCopy = {
  sheet: string;
  headers: [string, string, string];
  rows: Record<SettingKey, [label: string, hint: string]>;
  unlimited: string;
  result: Record<"LAST" | "HIGHEST" | "FIRST", string>;
  layout: Record<"ALL" | "ONE", string>;
  returnMode: Record<"TEACHER" | "AUTO", string>;
  guide: [string, string];
};

export const settingsCopy: Record<Locale, SettingsCopy> = {
  vi: {
    sheet: "Cài đặt",
    headers: ["Mục", "Giá trị", "Cách điền"],
    rows: {
      title: ["Tiêu đề bài tập", "Tối đa 150 ký tự."],
      instructions: [
        "Hướng dẫn cho học viên",
        "Hiện trước khi học viên bắt đầu làm bài.",
      ],
      attempts: ["Số lượt làm", "Số từ 1 đến 20, hoặc Không giới hạn."],
      minutes: [
        "Thời gian mỗi lượt (phút)",
        "Số từ 1 đến 480, hoặc Không giới hạn.",
      ],
      result: [
        "Điểm chính thức",
        "Chọn: Lượt nộp cuối, Lượt có điểm cao nhất hoặc Lượt nộp đầu.",
      ],
      layout: [
        "Hiển thị đề",
        "Chọn: Tất cả câu trên một trang hoặc Mỗi trang một câu.",
      ],
      shuffleQuestions: ["Trộn thứ tự câu", "Có hoặc Không."],
      shuffleOptions: ["Trộn phương án lựa chọn", "Có hoặc Không."],
      trackTabSwitches: ["Ghi nhận khi học viên rời tab", "Có hoặc Không."],
      fullscreen: ["Toàn màn hình khi làm bài", "Có hoặc Không."],
      returnMode: [
        "Trả điểm",
        "Chọn: Giáo viên duyệt và trả hoặc Tự trả điểm.",
      ],
    },
    unlimited: "Không giới hạn",
    result: {
      LAST: "Lượt nộp cuối",
      HIGHEST: "Lượt có điểm cao nhất",
      FIRST: "Lượt nộp đầu",
    },
    layout: { ALL: "Tất cả câu trên một trang", ONE: "Mỗi trang một câu" },
    returnMode: { TEACHER: "Giáo viên duyệt và trả", AUTO: "Tự trả điểm" },
    guide: [
      "Cài đặt",
      "Trang “Cài đặt” nhận tiêu đề, hướng dẫn, số lượt làm, thời gian và các tùy chọn làm bài. Ô Giá trị để trống thì giữ nguyên cài đặt đang có trong QLLH.",
    ],
  },
  en: {
    sheet: "Settings",
    headers: ["Setting", "Value", "How to fill"],
    rows: {
      title: ["Assignment title", "Up to 150 characters."],
      instructions: [
        "Instructions for learners",
        "Shown before learners start.",
      ],
      attempts: ["Attempts", "1 to 20, or Unlimited."],
      minutes: ["Minutes per attempt", "1 to 480, or Unlimited."],
      result: [
        "Official score",
        "Choose: Last submission, Highest score or First submission.",
      ],
      layout: [
        "Question display",
        "Choose: All questions on one page or One question per page.",
      ],
      shuffleQuestions: ["Shuffle questions", "Yes or No."],
      shuffleOptions: ["Shuffle options", "Yes or No."],
      trackTabSwitches: ["Record when learners leave the tab", "Yes or No."],
      fullscreen: ["Full screen while answering", "Yes or No."],
      returnMode: [
        "Return scores",
        "Choose: Teacher reviews and returns, or Return automatically.",
      ],
    },
    unlimited: "Unlimited",
    result: {
      LAST: "Last submission",
      HIGHEST: "Highest score",
      FIRST: "First submission",
    },
    layout: { ALL: "All questions on one page", ONE: "One question per page" },
    returnMode: {
      TEACHER: "Teacher reviews and returns",
      AUTO: "Return automatically",
    },
    guide: [
      "Settings",
      "The “Settings” sheet takes the title, instructions, attempts, time limit and answering options. Leave a value empty to keep the current setting in QLLH.",
    ],
  },
  "zh-CN": {
    sheet: "设置",
    headers: ["项目", "值", "填写方式"],
    rows: {
      title: ["作业标题", "最多 150 个字符。"],
      instructions: ["学员说明", "在学员开始作答前显示。"],
      attempts: ["作答次数", "1 到 20，或 不限。"],
      minutes: ["每次时长（分钟）", "1 到 480，或 不限。"],
      result: ["正式成绩", "选择：最后一次提交、最高分 或 第一次提交。"],
      layout: ["题目显示", "选择：全部题目在一页 或 每页一题。"],
      shuffleQuestions: ["打乱题目顺序", "是 或 否。"],
      shuffleOptions: ["打乱选项", "是 或 否。"],
      trackTabSwitches: ["记录学员离开页面", "是 或 否。"],
      fullscreen: ["作答时全屏", "是 或 否。"],
      returnMode: ["返回成绩", "选择：老师审核后返回 或 自动返回。"],
    },
    unlimited: "不限",
    result: { LAST: "最后一次提交", HIGHEST: "最高分", FIRST: "第一次提交" },
    layout: { ALL: "全部题目在一页", ONE: "每页一题" },
    returnMode: { TEACHER: "老师审核后返回", AUTO: "自动返回" },
    guide: [
      "设置",
      "“设置”页可填写标题、说明、作答次数、时长和作答选项。值留空则保留 QLLH 中的当前设置。",
    ],
  },
};

/** So khớp một giá trị với nhãn của mọi ngôn ngữ hoặc mã gốc. */
export function readChoice<K extends string>(
  value: string,
  pick: (copy: SettingsCopy) => Record<K, string>,
): K | null {
  const folded = fold(value);
  for (const copy of Object.values(settingsCopy))
    for (const [code, label] of Object.entries(pick(copy)) as [K, string][])
      if (fold(code) === folded || fold(label) === folded) return code;
  return null;
}

export const isUnlimited = (value: string) =>
  Object.values(settingsCopy).some(
    (copy) => fold(copy.unlimited) === fold(value),
  ) || ["0", "unlimited", "khonggioihan", "不限"].includes(fold(value));

/** Tìm mục cài đặt theo nhãn ở cột đầu (mọi ngôn ngữ) hoặc mã. */
export function readSettingKey(value: string): SettingKey | null {
  const folded = fold(value);
  if (!folded) return null;
  for (const key of settingKeys)
    if (
      fold(key) === folded ||
      Object.values(settingsCopy).some(
        (copy) => fold(copy.rows[key][0]) === folded,
      )
    )
      return key;
  return null;
}
