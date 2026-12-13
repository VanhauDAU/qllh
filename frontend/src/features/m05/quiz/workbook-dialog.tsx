"use client";

import { useId, useState } from "react";
import { useLocale } from "next-intl";
import { AlertCircle, Download, FileSpreadsheet, Upload } from "lucide-react";
import { quizTemplates, quizTotal, type Quiz } from "@qllh/domain";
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
      "Định dạng tệp không hợp lệ hoặc có công thức, macro hay nội dung nhúng.",
    TEMPLATE: "Tải lại mẫu để dùng đúng loại và phiên bản.",
    HEADERS: "Kiểm tra tên trang tính và tiêu đề cột.",
    ID: "Mã bị trùng hoặc có ký tự không hợp lệ.",
    TYPE: "Dạng câu không có trong mẫu này.",
    REFERENCE: "Mã câu, nhóm, lựa chọn hoặc ô không khớp.",
    VALUE: "Giá trị chưa đúng cách điền trong mẫu.",
    POINTS: "Nhập điểm dương, tối đa hai chữ số thập phân.",
    QUESTION: "Thiếu nội dung hoặc điểm câu.",
    CHOICES: "Kiểm tra danh sách lựa chọn.",
    KEY: "Kiểm tra số lượng và nội dung đáp án.",
    SLOTS: "Kiểm tra ô điền, vị trí và tổng điểm các ô.",
    LIMIT: "Tệp chưa có câu hợp lệ hoặc vượt giới hạn.",
  },
  en: {
    PACKAGE:
      "The workbook format is invalid or contains formulas, macros or embedded content.",
    TEMPLATE: "Download the correct template and version.",
    HEADERS: "Check the sheet name and column headers.",
    ID: "This ID is duplicated or contains invalid characters.",
    TYPE: "This question type is unavailable in the selected template.",
    REFERENCE: "A question, group, option or blank ID does not match.",
    VALUE: "Check the value against the template instructions.",
    POINTS: "Enter positive points with up to two decimals.",
    QUESTION: "The question needs a prompt and points.",
    CHOICES: "Check the answer options.",
    KEY: "Check the correct answers and required count.",
    SLOTS: "Check blank positions and their total points.",
    LIMIT: "No valid questions were found, or the workbook exceeds a limit.",
  },
  "zh-CN": {
    PACKAGE: "工作簿格式无效，或含公式、宏或嵌入内容。",
    TEMPLATE: "请下载正确题型和版本的模板。",
    HEADERS: "请检查工作表名称和表头。",
    ID: "编号重复或含有无效字符。",
    TYPE: "所选模板不支持该题型。",
    REFERENCE: "题目、题组、选项或空格编号不匹配。",
    VALUE: "请按照模板说明检查值。",
    POINTS: "请输入正分值，最多两位小数。",
    QUESTION: "缺少题干或分值。",
    CHOICES: "请检查选项。",
    KEY: "请检查正确答案及其数量。",
    SLOTS: "请检查空格的位置和总分。",
    LIMIT: "没有有效题目或工作簿超出限制。",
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
  const [template, setTemplate] =
    useState<(typeof quizTemplates)[number]>("mixed");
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
        <div className="grid gap-3 rounded-xl border bg-muted/35 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            {t.type}
            <select
              className="min-h-11 min-w-0 rounded-md border bg-background px-2 text-sm"
              value={template}
              onChange={(event) =>
                setTemplate(event.target.value as typeof template)
              }
            >
              {quizTemplates.map((value, index) => (
                <option key={value} value={value}>
                  {t.template[index]}
                </option>
              ))}
            </select>
          </label>
          <a
            className={buttonVariants({
              variant: "outline",
              className: "min-h-11 gap-2",
            })}
            href={`${endpoint}?template=${template}&locale=${locale}`}
          >
            <Download className="size-4" aria-hidden />
            {t.download}
          </a>
        </div>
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
                    {issue.sheet}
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
                    {index + 1}. {t.kinds[q.kind]} · {q.points / 100}{" "}
                    {t.points.toLowerCase()}
                  </span>
                  <strong className="font-medium">{q.prompt}</strong>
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
