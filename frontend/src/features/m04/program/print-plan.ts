import { lessonPlanMinutes, type LessonPlanContent } from "@qllh/domain/client";

/** Nhãn đã dịch cho phiếu in (truyền từ component, không phụ thuộc next-intl). */
export type PrintLabels = {
  heading: string;
  objectives: string;
  steps: string;
  content: string;
  preparation: string;
  studentNotes: string;
  teacherNote: string;
  minutes: (count: number) => string;
  total: (count: number) => string;
};

const escape = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * HTML của phiếu giáo án để in (A4). Mọi chữ do người dùng nhập đều được
 * escape — giáo án là văn bản thường (Q06), không bao giờ chèn HTML.
 */
export function lessonPlanPrintHtml(input: {
  plan: LessonPlanContent;
  className: string;
  lessonLabel: string;
  dateLabel: string;
  labels: PrintLabels;
  /** In kèm ghi chú riêng (chỉ giáo viên chọn). */
  includeTeacherNote: boolean;
  lang: string;
}) {
  const { plan, labels } = input;
  const block = (title: string, text: string) =>
    text.trim()
      ? `<section><h2>${escape(title)}</h2><p>${escape(text)}</p></section>`
      : "";
  const steps = plan.steps.filter((step) => step.title || step.note);
  const minutes = lessonPlanMinutes(steps);
  const stepRows = steps
    .map(
      (step, index) =>
        `<tr><td class="n">${index + 1}</td><td><strong>${escape(step.title)}</strong>${
          step.note ? `<p>${escape(step.note)}</p>` : ""
        }</td><td class="m">${step.minutes ? escape(labels.minutes(step.minutes)) : ""}</td></tr>`,
    )
    .join("");
  const title = plan.title.trim() || input.lessonLabel;
  return `<!doctype html><html lang="${escape(input.lang)}"><head><meta charset="utf-8"><title>${escape(
    `${labels.heading} — ${title}`,
  )}</title><style>
@page{size:A4;margin:16mm}
body{font:13px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans","PingFang SC","Microsoft YaHei",sans-serif;color:#111;margin:0}
header{border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:14px}
header small{color:#555;text-transform:uppercase;letter-spacing:.04em;font-size:11px}
h1{font-size:20px;margin:2px 0}
.meta{color:#444}
h2{font-size:13px;margin:0 0 4px;text-transform:uppercase;letter-spacing:.03em;color:#333}
section{margin:0 0 12px;break-inside:avoid}
p{margin:0;white-space:pre-line;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse}
td{border-top:1px solid #ddd;padding:5px 6px;vertical-align:top}
td.n{width:22px;color:#555}
td.m{width:70px;text-align:right;color:#555;white-space:nowrap}
td p{color:#444}
.total{text-align:right;color:#555;font-size:12px;margin-top:2px}
.private{border:1px dashed #999;padding:8px;border-radius:6px}
</style></head><body>
<header><small>${escape(labels.heading)}</small><h1>${escape(title)}</h1><div class="meta">${escape(
    [input.className, input.lessonLabel, input.dateLabel].join(" · "),
  )}</div></header>
${block(labels.objectives, plan.objectives)}
${
  steps.length
    ? `<section><h2>${escape(labels.steps)}</h2><table>${stepRows}</table>${
        minutes
          ? `<div class="total">${escape(labels.total(minutes))}</div>`
          : ""
      }</section>`
    : ""
}
${block(labels.content, plan.content)}
${block(labels.preparation, plan.preparation)}
${block(labels.studentNotes, plan.studentNotes)}
${
  input.includeTeacherNote && plan.teacherNote.trim()
    ? `<div class="private">${block(labels.teacherNote, plan.teacherNote)}</div>`
    : ""
}
</body></html>`;
}

/**
 * Mở phiếu trong một cửa sổ riêng rồi gọi hộp in của trình duyệt. Trả về
 * false khi trình duyệt chặn cửa sổ bật lên.
 */
export function printHtml(html: string) {
  const win = window.open("", "_blank", "width=820,height=1000");
  if (!win) return false;
  win.opener = null;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  // Đợi trang vẽ xong (phông chữ) rồi mới in.
  win.setTimeout(() => win.print(), 250);
  return true;
}
