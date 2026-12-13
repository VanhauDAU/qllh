import type { Locale, QuizQuestion } from "@qllh/domain";

export const workbookGuide = {
  vi: {
    title: "Hướng dẫn nhập câu hỏi vào QLLH",
    headers: ["Mục", "Cách điền"],
    steps: [
      [
        "Một tệp cho mọi dạng câu",
        "Mỗi dòng Questions chọn một mã ở cột type. Có thể phối hợp tất cả dạng câu trong cùng tệp.",
      ],
      [
        "Explanations",
        "Mỗi dòng ghi question_id và explanation. Để trống target_id và answer cho giải thích chung. Với chọn đáp án, target_id là mã lựa chọn hoặc TRUE/FALSE. Với câu điền, ghi mã ô và đáp án cụ thể. Câu viết ngắn dùng target_id là text.",
      ],
      [
        "Điền trực tiếp và ngân hàng từ",
        "Có thể viết Tôi [là|đến từ] Việt Nam trong prompt và bỏ qua Slots, Answers của câu đó. Mã ô tự tạo là B1, B2… Trang WordBank nhận question_id và word, mỗi lựa chọn một dòng.",
      ],
      [
        "Bắt đầu",
        "Chỉ nhập dữ liệu từ hàng 2 trong Groups, Questions, Options, Slots và Answers. Dùng đúng tên trang và tiêu đề cột. Giữ nguyên Meta. Các trang Example_* chỉ để xem hoặc sao chép dữ liệu theo từng cột.",
      ],
      [
        "Thứ tự",
        "Thứ tự dòng trong Groups là thứ tự nhóm. Thứ tự dòng trong Questions là thứ tự câu trong mỗi nhóm. Thứ tự dòng trong Options và Slots là thứ tự lựa chọn và ô điền. Bỏ qua hàng hoàn toàn trống.",
      ],
      [
        "Groups",
        "Không bắt buộc. group_id là mã nhóm duy nhất. Điền title và passage. Với nhóm nghe, ghi chỉ dẫn vào passage và gắn audio trong QLLH sau khi nhập.",
      ],
      [
        "Questions",
        "Bắt buộc có question_id, type, prompt, points. group_id để trống với câu độc lập. scoring mặc định AUTO; ESSAY luôn chấm tay. case_sensitive mặc định TRUE. Gõ FALSE để bỏ phân biệt hoa thường; dấu và dấu câu vẫn được so khớp.",
      ],
      [
        "Mã liên kết",
        "Mã dài 1–64 ký tự, dùng chữ Latin, số, gạch ngang hoặc gạch dưới. question_id và group_id là duy nhất trong trang của chúng. Lặp lại mã câu ở Options, Slots và Answers. Mã lựa chọn và ô chỉ cần duy nhất trong cùng một câu.",
      ],
      [
        "TRUE_FALSE",
        "Không tạo Options. Tạo đúng một dòng Answers với target_id là TRUE hoặc FALSE, để trống accepted.",
      ],
      [
        "SINGLE / MULTIPLE",
        "Nhập 2–12 dòng Options cho mỗi câu. Mỗi phương án gồm option_id và text. Answers dùng option_id ở cột target_id, để trống accepted. SINGLE có đúng 1 đáp án, MULTIPLE có từ 2 đáp án đúng và chấm theo tập đáp án khớp hoàn toàn.",
      ],
      [
        "BLANKS",
        "Nhập một dòng Slots cho mỗi ô, gồm slot_id, label và points. Dùng {{1}}, {{2}} trong prompt để chèn ô theo thứ tự dòng Slots. Ô chưa được chèn sẽ nằm bên dưới đề. Answers dùng slot_id ở target_id và câu trả lời ở accepted. Bỏ trống row và column.",
      ],
      [
        "TABLE",
        "Dùng Slots và Answers cho ô học viên phải điền. Thêm tiêu đề và dữ kiện trong TableCells: ROW_HEADER điền cột row, COLUMN_HEADER điền cột column, TEXT điền cả hai tọa độ. Tiêu đề và dữ kiện gõ vào text. Một ô dữ kiện không được trùng với Slots. Tối đa 20 hàng và 10 cột.",
      ],
      [
        "SHORT / REWRITE",
        "Chọn AUTO và thêm Answers với target_id là text. Với câu chấm tay, chọn MANUAL và bỏ qua Answers. Mỗi câu trả lời tương đương ghi trên một dòng Answers riêng.",
      ],
      [
        "ESSAY",
        "Điền đề và điểm ở Questions, chọn MANUAL. Bỏ qua Options, Slots và Answers.",
      ],
      [
        "Điểm",
        "Điểm là số dương, tối đa 2 chữ số thập phân. Tổng điểm ô bằng điểm câu điền. Tổng điểm đề phải nằm trong thang điểm cấu hình của QLLH. Câu và ô bỏ trống nhận 0.",
      ],
      [
        "Định dạng tệp",
        "Lưu .xlsx, tối đa 50 MB, tối đa 100 câu và 40 nhóm. Chỉ dùng giá trị, không dùng công thức, macro, liên kết dữ liệu ngoài hay đối tượng nhúng. Dùng ô kiểu Văn bản nếu đáp án có số 0 ở đầu.",
      ],
      [
        "Kiểm tra trước khi lưu",
        "Tải tệp lên để xem câu hỏi, đáp án và tổng điểm. Sửa lỗi dựa vào tên trang, hàng và cột rồi tải lại. Xác nhận để thêm vào cuối bản nháp. Ảnh và âm thanh được gắn từ tệp đề sau khi nhập.",
      ],
    ],
  },
  en: {
    title: "Importing questions into QLLH",
    headers: ["Topic", "Instructions"],
    steps: [
      [
        "Mix question types",
        "Choose one type per Questions row. All supported types can be mixed in one file.",
      ],
      [
        "Explanations",
        "Enter question_id and explanation. Leave target_id and answer empty for the whole question. For choices enter the option ID or TRUE/FALSE. For blanks enter the slot ID and particular answer. For short text answers use target_id text.",
      ],
      [
        "Inline blanks and word bank",
        "You can write I [am|come] from Vietnam in prompt and omit Slots and Answers for that question. Generated slot IDs are B1, B2 and so on. In WordBank give the question_id and one word per row.",
      ],
      [
        "Start here",
        "Enter data beginning on row 2 of Groups, Questions, Options, Slots and Answers. Keep sheet names, headers and Meta intact. Example_* sheets show exactly what to enter and can be copied column by column.",
      ],
      [
        "Order",
        "Group and question rows determine their order. Options and Slots rows determine the order within each question. Empty rows are skipped.",
      ],
      [
        "Groups",
        "Optional. Enter a unique group_id, a title and a passage. For listening groups, use passage for instructions and attach the audio in QLLH after import.",
      ],
      [
        "Questions",
        "Enter question_id, type, prompt and points. Leave group_id empty for a standalone question. Scoring defaults to AUTO. ESSAY is manual. Set case_sensitive to FALSE to ignore letter case. Diacritics and punctuation are retained.",
      ],
      [
        "IDs",
        "Use 1–64 Latin letters, digits, underscores or hyphens. Question and group IDs are unique within their sheets. Repeat the question ID on Options, Slots and Answers. Option and slot IDs are unique within each question.",
      ],
      [
        "TRUE_FALSE",
        "Skip Options. Enter one Answers row with TRUE or FALSE in target_id. Leave accepted empty.",
      ],
      [
        "SINGLE / MULTIPLE",
        "Enter 2–12 Options rows per question. Each option has an option_id and text. In Answers, use the correct option_id in target_id and leave accepted empty. SINGLE has one key. MULTIPLE has at least two and requires an exact set.",
      ],
      [
        "BLANKS",
        "Use one Slots row per blank with slot_id, label and points. In prompt, {{1}}, {{2}} place blanks in slot order. Unplaced blanks appear below the prompt. In Answers, use the slot_id as target_id and supply accepted. Leave row and column empty.",
      ],
      [
        "TABLE",
        "Use Slots and Answers for graded blanks. Add headings and given values in TableCells: ROW_HEADER takes a row, COLUMN_HEADER a column, TEXT both. Enter the label or value in text. A given value cannot overlap a slot. Maximum 20 rows and 10 columns.",
      ],
      [
        "SHORT / REWRITE",
        "For AUTO, enter Answers with target_id set to text. For MANUAL, leave Answers empty for that question. Use one Answers row per accepted alternative.",
      ],
      [
        "ESSAY",
        "Enter the prompt and points in Questions with MANUAL scoring. Skip Options, Slots and Answers.",
      ],
      [
        "Points",
        "Enter positive numbers with up to two decimals. Slot points must add up to question points. The assignment total must fit the configured grading scale. Unanswered items and blanks earn zero.",
      ],
      [
        "File requirements",
        "Save as .xlsx, up to 50 MB, 100 questions and 40 groups. Enter values only. Formulas, macros, external data links and embedded objects are rejected. Use Text format to preserve leading zeroes.",
      ],
      [
        "Review and save",
        "Upload the file to review questions, answers and total points. Fix errors using the reported sheet, row and column. Confirm to append the batch to the draft. Attach images and audio from assignment files after import.",
      ],
    ],
  },
  "zh-CN": {
    title: "QLLH 题目导入说明",
    headers: ["项目", "填写方法"],
    steps: [
      [
        "可混合题型",
        "在 Questions 表的 type 列为每行选择题型。同一文件可混合全部支持的题型。",
      ],
      [
        "Explanations",
        "填写 question_id 和 explanation。全题解析可留空 target_id 和 answer。选择题填选项编号或 TRUE/FALSE。填空题填空格编号和具体答案。简答题的 target_id 填 text。",
      ],
      [
        "直接输入填空和词库",
        "可在 prompt 中写“我[是|来自]越南”，并省略该题的 Slots 和 Answers。空格编号为 B1、B2 等。在 WordBank 填 question_id，每行一个词。",
      ],
      [
        "开始",
        "从 Groups、Questions、Options、Slots 和 Answers 的第 2 行开始填写。请保留工作表名称、表头和 Meta。Example_* 是完整示例，可复制相应列。",
      ],
      [
        "顺序",
        "Groups 的行顺序决定题组顺序。Questions 的行顺序决定题组内的题目顺序。选项和填空也按各自行顺序排列。完全空白的行会跳过。",
      ],
      [
        "Groups",
        "可选。填写唯一的 group_id、title 和 passage。听力题组可在 passage 填说明，导入后在 QLLH 添加音频。",
      ],
      [
        "Questions",
        "必填 question_id、type、prompt 和 points。独立题的 group_id 留空。scoring 默认为 AUTO，ESSAY 始终人工评分。case_sensitive 默认 TRUE，填 FALSE 忽略大小写，仍核对重音和标点。",
      ],
      [
        "编号",
        "编号使用 1–64 个拉丁字母、数字、下划线或连字符。题目和题组编号在各自工作表唯一。Options、Slots 和 Answers 使用同一个题目编号。选项和空格编号在本题内唯一。",
      ],
      [
        "TRUE_FALSE",
        "无需填写 Options。在 Answers 中填写一行，target_id 填 TRUE 或 FALSE，accepted 留空。",
      ],
      [
        "SINGLE / MULTIPLE",
        "每题填写 2–12 行 Options，每行填 option_id 和 text。Answers 的 target_id 填正确选项编号。单选只有 1 个答案，多选至少 2 个且必须完全匹配。",
      ],
      [
        "BLANKS",
        "每空在 Slots 填一行，包括 slot_id、label 和 points。在题干中用 {{1}}、{{2}} 按顺序插入空格，未插入的空格显示在题干下。Answers 的 target_id 填 slot_id，accepted 填答案。row 和 column 留空。",
      ],
      [
        "TABLE",
        "与填空题填写方法相同，但须填写 row（1–20）和 column（1–10）。同题的坐标不能重复。答案通过 slot_id 关联。",
      ],
      [
        "SHORT / REWRITE",
        "自动评分填 AUTO，Answers 的 target_id 填 text。人工评分填 MANUAL，该题无需填 Answers。每个可接受答案占一行。",
      ],
      [
        "ESSAY",
        "在 Questions 填题干与分值并选择 MANUAL。无需填写 Options、Slots 和 Answers。",
      ],
      [
        "分值",
        "分值必须为正数，最多两位小数。各空格分值之和必须等于题目分值。总分不得超过 QLLH 的配置上限。未作答得 0 分。",
      ],
      [
        "文件要求",
        "保存为 .xlsx，最多 50 MB、100 题和 40 个题组。只填写值。系统拒绝公式、宏、外部数据链接和嵌入对象。保留前导零时请使用文本格式。",
      ],
      [
        "预览和保存",
        "上传后核对题目、答案和总分。按提示的页名、行和列修正错误，再上传。确认后将题目追加到草稿。导入后可在编辑器中从作业附件添加图片和音频。",
      ],
    ],
  },
} satisfies Record<
  Locale,
  { title: string; headers: string[]; steps: string[][] }
>;

const sample = {
  vi: {
    group: "Đọc đoạn văn",
    passage: "Lan trồng ba cây. Sau đó Lan trồng thêm một cây.",
    prompts: [
      "Lan trồng thêm một cây. Mệnh đề đúng hay sai?",
      "Cuối cùng Lan có bao nhiêu cây?",
      "Chọn hai số có trong đoạn văn.",
      "Lan có {{1}} cây.",
      "Điền số cây ban đầu và số cây trồng thêm.",
      "Viết số cây cuối cùng bằng chữ.",
      "Viết lại câu: Lan có 4 cây.",
      "Kể về một việc em đã làm để chăm sóc cây.",
    ],
    four: "bốn",
    final: "Lan có bốn cây.",
    labels: ["Số cây ban đầu", "Số cây trồng thêm"],
  },
  en: {
    group: "Read the passage",
    passage: "Lan planted three trees. Then Lan planted one more.",
    prompts: [
      "Lan planted one more tree. Is this true?",
      "How many trees did Lan plant in total?",
      "Choose the two numbers in the passage.",
      "Lan planted {{1}} trees.",
      "Fill in the initial number and the number added.",
      "Write the total number in words.",
      "Rewrite: Lan planted 4 trees.",
      "Describe something you did to take care of a plant.",
    ],
    four: "four",
    final: "Lan planted four trees.",
    labels: ["Initial number", "Number added"],
  },
  "zh-CN": {
    group: "阅读短文",
    passage: "兰种了三棵树。后来兰又种了一棵。",
    prompts: [
      "兰后来又种了一棵树。这个说法正确吗？",
      "兰一共种了几棵树？",
      "请选择短文中的两个数字。",
      "兰一共种了 {{1}} 棵树。",
      "填写最初的数量和后来增加的数量。",
      "用汉字写出总数。",
      "改写：兰种了 4 棵树。",
      "写一写你照顾植物的一次经历。",
    ],
    four: "四",
    final: "兰种了四棵树。",
    labels: ["最初数量", "增加数量"],
  },
} satisfies Record<
  Locale,
  {
    group: string;
    passage: string;
    prompts: string[];
    four: string;
    final: string;
    labels: string[];
  }
>;

export function exampleRows(
  types: readonly QuizQuestion["kind"][],
  locale: Locale,
  grouped: boolean,
) {
  const example = sample[locale];
  const correct = (id: string, target: string, value = "") => [
    id,
    target,
    value,
  ];
  const sheets = {
    Groups: grouped ? [["G01", example.group, example.passage]] : [],
    Questions: [] as Array<Array<string | number>>,
    Options: [] as Array<Array<string | number>>,
    Slots: [] as Array<Array<string | number>>,
    Answers: [] as Array<Array<string | number>>,
    Explanations: [] as Array<Array<string | number>>,
    WordBank: [] as Array<Array<string | number>>,
    TableCells: [] as Array<Array<string | number>>,
  };
  const order = [
    "TRUE_FALSE",
    "SINGLE",
    "MULTIPLE",
    "BLANKS",
    "TABLE",
    "SHORT",
    "REWRITE",
    "ESSAY",
  ];
  for (const type of types) {
    const index = order.indexOf(type);
    const id = `Q0${index + 1}`;
    sheets.Questions.push([
      id,
      type,
      example.prompts[index]!,
      1,
      grouped ? "G01" : "",
      type === "ESSAY" ? "MANUAL" : "AUTO",
      "FALSE",
    ]);
    switch (type) {
      case "TRUE_FALSE":
        sheets.Answers.push(correct(id, "TRUE"));
        break;
      case "SINGLE":
      case "MULTIPLE":
        sheets.Options.push([id, "A", "1"], [id, "B", "3"], [id, "C", "4"]);
        if (type === "SINGLE") sheets.Answers.push(correct(id, "C"));
        else sheets.Answers.push(correct(id, "A"), correct(id, "B"));
        break;
      case "BLANKS":
        sheets.Slots.push([id, "S1", example.labels[0]!, 1]);
        sheets.Answers.push(correct(id, "S1", "4"));
        break;
      case "TABLE":
        sheets.TableCells.push(
          [id, "COLUMN_HEADER", "", 1, example.labels[0]!],
          [id, "COLUMN_HEADER", "", 2, example.labels[1]!],
          [id, "TEXT", 1, 3, example.group],
        );
        sheets.Slots.push(
          [id, "S1", example.labels[0]!, 0.5, 1, 1],
          [id, "S2", example.labels[1]!, 0.5, 1, 2],
        );
        sheets.Answers.push(correct(id, "S1", "3"), correct(id, "S2", "1"));
        break;
      case "SHORT":
        sheets.Answers.push(
          correct(id, "text", example.four),
          correct(id, "text", "4"),
        );
        break;
      case "REWRITE":
        sheets.Answers.push(correct(id, "text", example.final));
        break;
    }
  }
  if (sheets.Questions.length) {
    const [questionId] = sheets.Questions[0]!;
    sheets.Explanations.push([questionId!, "", "", example.passage]);
  }
  return sheets;
}
