"use client";

import { useId, useState } from "react";
import { useLocale } from "next-intl";
import { AlertCircle, Download, FileSpreadsheet, Upload } from "lucide-react";
import { quizTotal, type Quiz } from "@qllh/domain";
import { Button, buttonVariants } from "@qllh/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@qllh/ui/components/dialog";
import { Input } from "@qllh/ui/components/input";
import { useQuizLabels } from "./labels";
import { formatQuizKey } from "./quiz-player";

export type WorkbookPreview = {
  quiz?: Quiz;
  version: number;
  draftToken: string;
  errors: Array<{ sheet: string; row: number; column: string; code: string }>;
};

const messages = {
  vi: {
    PACKAGE:
      "Tệp không mở được, hoặc có công thức, macro, gộp ô hay nội dung nhúng. Lưu lại thành .xlsx chỉ chứa giá trị.",
    TEMPLATE: "Tệp không đúng mẫu. Tải mẫu mới ở trên rồi điền lại.",
    HEADERS: "Tiêu đề cột đã bị sửa. Giữ nguyên dòng tiêu đề như trong mẫu.",
    ID: "Mã đoạn văn bị trống, quá dài hoặc trùng.",
    TYPE: "Chọn dạng câu trong danh sách. Điền vào bảng thêm trong ứng dụng.",
    REFERENCE: "Không tìm thấy mã này ở trang Đoạn văn.",
    VALUE: "Giá trị chưa đúng cách điền hoặc quá dài.",
    POINTS: "Nhập điểm dương, tối đa hai chữ số thập phân.",
    QUESTION: "Thiếu nội dung câu hỏi hoặc điểm.",
    CHOICES: "Cần ít nhất 2 phương án.",
    KEY: "Đáp án đúng chưa hợp lệ: Một đáp án ghi 1 chữ cái, Nhiều đáp án ghi từ 2 chữ cái, Đúng/Sai ghi Đúng hoặc Sai.",
    BLANKS: "Ghi đáp án trong ngoặc vuông, ví dụ 我[是]越南人。",
    SLOTS: "Điểm câu quá nhỏ để chia cho các ô trống.",
    LIMIT:
      "Tệp chưa có câu hợp lệ hoặc vượt giới hạn (100 câu, tổng 1000 điểm).",
  },
  en: {
    PACKAGE:
      "The file can't be read, or contains formulas, macros, merged cells or embedded content. Save it as a values-only .xlsx.",
    TEMPLATE:
      "This isn't the current template. Download it above and fill it in again.",
    HEADERS:
      "Column headers were changed. Keep the header row as in the template.",
    ID: "The passage code is empty, too long or duplicated.",
    TYPE: "Pick a type from the list. Add table questions in the app.",
    REFERENCE: "This code isn't on the Passages sheet.",
    VALUE: "This value doesn't follow the template or is too long.",
    POINTS: "Enter positive points with up to two decimals.",
    QUESTION: "The question needs text and points.",
    CHOICES: "Enter at least two options.",
    KEY: "Check the correct answer: one letter for single choice, two or more for multiple choice, True or False for true/false.",
    BLANKS: "Write answers in square brackets, e.g. I [am] a student.",
    SLOTS: "The points are too small to split across the blanks.",
    LIMIT:
      "No valid questions, or a limit was exceeded (100 questions, 1000 points).",
  },
  "zh-CN": {
    PACKAGE:
      "无法读取文件，或含公式、宏、合并单元格或嵌入内容。请另存为仅含数值的 .xlsx。",
    TEMPLATE: "文件不是当前模板。请在上方下载模板后重新填写。",
    HEADERS: "表头已被修改，请保持与模板一致。",
    ID: "材料编号为空、过长或重复。",
    TYPE: "请从列表中选择题型。表格填空题请在应用中添加。",
    REFERENCE: "阅读材料页中没有此编号。",
    VALUE: "填写方式不正确或内容过长。",
    POINTS: "请输入正分值，最多两位小数。",
    QUESTION: "缺少题干或分值。",
    CHOICES: "至少需要两个选项。",
    KEY: "正确答案无效：单选填一个字母，多选填两个或以上字母，判断题填 对 或 错。",
    BLANKS: "请用方括号写出答案，例如 我[是]越南人。",
    SLOTS: "分值过小，无法分配到各个空。",
    LIMIT: "没有有效题目或超出限制（100 道题，总分 1000）。",
  },
};

export function WorkbookDialog({
  endpoint,
  onClose,
  onInspect,
  onImport,
}: {
  endpoint: string;
  onClose: () => void;
  onInspect: (file: File) => Promise<WorkbookPreview | null>;
  onImport: (preview: WorkbookPreview) => Promise<boolean>;
}) {
  const t = useQuizLabels();
  const locale = useLocale();
  const fieldId = useId();
  const [imported, setImported] = useState<WorkbookPreview | null>(null);
  const [filename, setFilename] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function inspect(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setFilename(file.name);
    setImported(null);
    try {
      const result = await onInspect(file);
      if (result) setImported(result);
      else setError(t.importError);
    } catch {
      setError(t.importError);
    } finally {
      setBusy(false);
    }
  }
  const text = messages[locale as keyof typeof messages] ?? messages.vi;
  const errors = imported?.errors ?? [];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="max-h-[90dvh] gap-4 overflow-y-auto p-4 sm:max-w-[38rem] sm:p-6"
        closeLabel={t.close}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5 text-primary" aria-hidden />
            {t.import}
          </DialogTitle>
          <DialogDescription>{t.workbookAbout}</DialogDescription>
        </DialogHeader>
        <ol className="grid gap-2 rounded-xl border bg-muted/35 p-3 text-sm">
          {[t.workbookStep1, t.workbookStep2, t.workbookStep3].map(
            (step, index) => (
              <li key={index} className="flex items-start gap-2.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                  {index + 1}
                </span>
                <span className="grid min-w-0 flex-1 justify-items-start gap-2 pt-0.5">
                  {step}
                  {index === 0 && (
                    <a
                      className={buttonVariants({
                        variant: "outline",
                        className: "min-h-11 gap-2 bg-card",
                      })}
                      href={`${endpoint}?locale=${locale}`}
                    >
                      <Download className="size-4" aria-hidden />
                      {t.download}
                    </a>
                  )}
                </span>
              </li>
            ),
          )}
        </ol>
        <div className="grid gap-1.5 rounded-xl border border-dashed p-3">
          <label
            htmlFor={fieldId}
            className="flex items-center gap-2 text-sm font-medium"
          >
            <Upload className="size-4 text-primary" aria-hidden />
            {t.workbookFile}
          </label>
          <Input
            id={fieldId}
            type="file"
            accept=".xlsx"
            disabled={busy}
            className="min-h-11"
            onChange={(event) => {
              void inspect(event.target.files?.[0]);
              event.currentTarget.value = "";
            }}
          />
          <p className="text-xs text-muted-foreground">
            {t.workbookLimit}
            {filename && ` · ${filename}`}
          </p>
        </div>
        {busy && (
          <p role="status" className="text-sm text-muted-foreground">
            {t.checking}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 p-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}
        {errors.length > 0 && (
          <div
            role="alert"
            className="grid gap-2 rounded-xl border border-destructive/30 p-3"
          >
            <h3 className="flex items-start gap-2 text-sm font-semibold">
              <AlertCircle
                className="size-4 shrink-0 text-destructive"
                aria-hidden
              />
              {t.fileErrors}
            </h3>
            <ul className="grid max-h-48 gap-2 divide-y overflow-y-auto text-sm">
              {errors.map((issue, index) => (
                <li className="grid gap-0.5 pt-2" key={index}>
                  <strong>
                    {issue.sheet || t.workbookFile}
                    {issue.row ? ` · ${t.row} ${issue.row}` : ""}
                    {issue.column ? ` · ${t.column} ${issue.column}` : ""}
                  </strong>
                  <span className="text-muted-foreground">
                    {text[issue.code as keyof typeof text] ?? t.importError}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {imported?.quiz && (
          <section className="grid gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{t.preview}</h3>
              <span className="rounded-full bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
                {imported.quiz.questions.length} {t.questions.toLowerCase()} ·{" "}
                {t.total} {quizTotal(imported.quiz) / 100}
              </span>
            </div>
            <ol className="max-h-60 divide-y overflow-y-auto rounded-lg border text-sm">
              {imported.quiz.questions.map((q, index) => (
                <li key={q.id} className="grid gap-1 p-3 wrap-anywhere">
                  <span className="text-xs font-medium text-muted-foreground">
                    {t.questionNumber} {index + 1} · {t.kinds[q.kind]} ·{" "}
                    {q.points / 100} {t.points.toLowerCase()}
                  </span>
                  {q.groupId && (
                    <span className="text-xs text-primary">
                      {
                        imported.quiz!.groups.find(
                          (group) => group.id === q.groupId,
                        )?.title
                      }
                    </span>
                  )}
                  <strong className="font-medium">
                    {q.prompt.replace(/\{\{\d+\}\}/gu, "____")}
                  </strong>
                  <p className="text-xs text-muted-foreground">
                    {q.key
                      ? `${t.correct} · ${formatQuizKey(q, q.key, t)}`
                      : t.manual}
                  </p>
                </li>
              ))}
            </ol>
            <p className="text-sm text-muted-foreground">{t.appendHint}</p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={onClose}
              >
                {t.cancel}
              </Button>
              <Button
                type="button"
                className="min-h-11"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    if (await onImport(imported)) onClose();
                    else setError(t.stale);
                  } catch {
                    setError(t.importError);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {t.confirm}
              </Button>
            </div>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
}
