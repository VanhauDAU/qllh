/**
 * Khung HTML chung cho mọi email gửi đi (dựng lúc gửi, trong job `email`).
 *
 * Nơi tạo email chỉ viết văn bản thuần theo vài quy ước nhỏ; khung này biến
 * chúng thành email có logo, tên workspace, tiêu đề, nút hành động và chân
 * trang. Văn bản thuần vẫn được gửi kèm (phần `text`) cho trình đọc thư cũ.
 *
 * Quy ước văn bản (đoạn cách nhau bằng một dòng trống):
 * - Đoạn chỉ có một URL, hoặc `Nhãn: URL` → nút bấm (nhãn mặc định nếu thiếu).
 * - Đoạn mọi dòng bắt đầu bằng `• ` → danh sách.
 * - Đoạn một dòng `Nhãn: giá trị` (nhãn ngắn) → dòng thông tin.
 * - Câu song ngữ `Tiếng Việt / 中文` → dòng chính và dòng phụ mờ hơn.
 */

export const EMAIL_BRAND = "BichTaiEDU";

const COLORS = {
  primary: "#0e7c5e",
  primarySoft: "#e3f4ec",
  ink: "#1f2a37",
  muted: "#6b7280",
  border: "#e5e7eb",
  page: "#f3f5f4",
  card: "#ffffff",
};

export type EmailLayoutInput = {
  subject: string;
  text: string;
  /** Tên workspace (trung tâm/giáo viên) gửi thư; bỏ trống với thư hệ thống. */
  workspaceName?: string;
  /** Tên người nhận nếu biết, để chào hỏi. */
  recipientName?: string;
  /** Nhãn nút khi đoạn chỉ có URL. */
  actionLabel?: string;
  /** Thư về tài khoản/bảo mật: nhắc bỏ qua nếu không phải người yêu cầu. */
  securityNote?: boolean;
  appUrl: string;
  now?: Date;
};

const URL_ONLY = /^https?:\/\/\S+$/;
const LABELED_URL = /^([^\n]{1,80}?):\s*(https?:\/\/\S+)$/;
const INFO_ROW = /^([^:\n]{1,48}):\s+(.+)$/;
const CJK = /[㐀-鿿]/;

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Bỏ tiền tố thương hiệu cũ trong tiêu đề để dùng tên hiện tại. */
export function brandSubject(subject: string) {
  return subject.replace(/^QLLH\s*·\s*/, `${EMAIL_BRAND} · `);
}

/** Tách `Tiếng Việt / 中文` thành dòng chính + dòng phụ; không tách nếu không có chữ Trung. */
function splitBilingual(value: string): [string, string?] {
  const index = value.search(/\s\/\s(?=[^/]*[㐀-鿿])/);
  if (index < 0 || CJK.test(value.slice(0, index))) return [value];
  return [value.slice(0, index).trim(), value.slice(index + 3).trim()];
}

function linkify(value: string) {
  return escapeHtml(value).replace(
    /https?:\/\/[^\s<]+/g,
    (url) =>
      `<a href="${url}" class="link" style="color:${COLORS.primary};text-decoration:underline;word-break:break-all">${url}</a>`,
  );
}

function bilingualHtml(value: string, size = 15) {
  const [main, secondary] = splitBilingual(value);
  const first = `<div style="font-size:${size}px;line-height:1.6;color:${COLORS.ink}" class="ink">${linkify(main)}</div>`;
  return secondary
    ? `${first}<div style="font-size:${size - 2}px;line-height:1.6;color:${COLORS.muted};margin-top:2px" class="muted">${linkify(secondary)}</div>`
    : first;
}

function buttonHtml(url: string, label: string) {
  const [main, secondary] = splitBilingual(label);
  const text = secondary ? `${main} · ${secondary}` : main;
  const href = escapeHtml(url);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px">
  <tr><td align="center" bgcolor="${COLORS.primary}" style="border-radius:10px">
    <a href="${href}" target="_blank" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(text)}</a>
  </td></tr>
</table>
<div style="font-size:12px;line-height:1.6;color:${COLORS.muted};margin-top:10px" class="muted">Nếu nút không hoạt động, sao chép liên kết sau vào trình duyệt / 如果按钮无法打开，请复制以下链接：<br><a href="${href}" class="link" style="color:${COLORS.primary};word-break:break-all">${href}</a></div>`;
}

type InfoRow = { label: string; value: string };

/** Các dòng `Nhãn: giá trị` liền nhau gộp vào một khung, ngăn bằng đường kẻ. */
function infoPanelHtml(rows: InfoRow[]) {
  const cells = rows
    .map(({ label, value }, index) => {
      const [main, secondary] = splitBilingual(label);
      const labelText = secondary ? `${main} · ${secondary}` : main;
      const rule = index > 0 ? `border-top:1px solid ${COLORS.border};` : "";
      return `<tr><td style="${rule}padding:11px 16px" class="rule">
    <div style="font-size:12px;letter-spacing:.02em;color:${COLORS.muted}" class="muted">${escapeHtml(labelText)}</div>
    <div style="font-size:15px;font-weight:600;color:${COLORS.ink};margin-top:2px" class="ink">${linkify(value)}</div>
  </td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page};border-radius:10px" class="panel">${cells}</table>`;
}

function listHtml(lines: string[]) {
  const items = lines
    .map((line) => line.replace(/^•\s*/, ""))
    .map(
      (line) =>
        `<tr><td valign="top" style="padding:6px 10px 6px 0;color:${COLORS.primary};font-size:15px">•</td><td style="padding:6px 0;font-size:14px;line-height:1.5;color:${COLORS.ink}" class="ink">${linkify(line)}</td></tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page};border-radius:10px" class="panel"><tr><td style="padding:8px 16px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${items}</table></td></tr></table>`;
}

function infoRow(line: string): InfoRow | null {
  const info = INFO_ROW.exec(line);
  // Chỉ nhãn ngắn kiểu "Lý do / 原因: …", không phải câu có dấu hai chấm.
  if (
    !info ||
    /[.!?。]/.test(info[1]!) ||
    info[2]!.startsWith("/") ||
    /https?:\/\//.test(info[2]!)
  )
    return null;
  return { label: info[1]!.trim(), value: info[2]!.trim() };
}

type Block = { info: InfoRow } | { html: string };

function block(paragraph: string, actionLabel: string): Block {
  const lines = paragraph.split("\n").map((line) => line.trim());
  if (lines.length === 1) {
    const line = lines[0]!;
    if (URL_ONLY.test(line)) return { html: buttonHtml(line, actionLabel) };
    const labeled = LABELED_URL.exec(line);
    if (labeled) return { html: buttonHtml(labeled[2]!, labeled[1]!.trim()) };
    const info = infoRow(line);
    if (info) return { info };
    return { html: bilingualHtml(line) };
  }
  if (lines.every((line) => line.startsWith("•") || line.startsWith("…")))
    return { html: listHtml(lines) };
  return { html: lines.map((line) => bilingualHtml(line)).join("") };
}

function blocksHtml(paragraphs: string[], actionLabel: string) {
  const out: string[] = [];
  let rows: InfoRow[] = [];
  const flush = () => {
    if (rows.length) out.push(infoPanelHtml(rows));
    rows = [];
  };
  for (const paragraph of paragraphs) {
    const item = block(paragraph, actionLabel);
    if ("info" in item) rows.push(item.info);
    else {
      flush();
      out.push(item.html);
    }
  }
  flush();
  return out
    .map((html) => `<tr><td style="padding:0 0 16px">${html}</td></tr>`)
    .join("");
}

/** Văn bản đầu tiên (không phải link) làm dòng xem trước trong hộp thư. */
function preheader(paragraphs: string[]) {
  const first = paragraphs.find((p) => !/https?:\/\//.test(p)) ?? "";
  return splitBilingual(first.split("\n")[0] ?? "")[0].slice(0, 140);
}

export function renderEmailHtml(input: EmailLayoutInput) {
  const appUrl = input.appUrl.replace(/\/+$/, "");
  const subject = brandSubject(input.subject);
  const [title = subject, ...context] = subject
    .replace(new RegExp(`^${EMAIL_BRAND}\\s*·\\s*`), "")
    .split(/\s+·\s+/);
  const [titleMain, titleSecondary] = splitBilingual(title);
  const paragraphs = input.text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const actionLabel = input.actionLabel ?? "Mở liên kết / 打开链接";
  const blocks = blocksHtml(paragraphs, actionLabel);
  const greeting = input.recipientName
    ? `<tr><td style="padding:0 0 14px;font-size:15px;color:${COLORS.ink}" class="ink">Xin chào <strong>${escapeHtml(input.recipientName)}</strong>, <span style="color:${COLORS.muted}" class="muted">您好，</span></td></tr>`
    : "";
  const workspace = input.workspaceName
    ? `<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:${COLORS.primarySoft};color:${COLORS.primary};font-size:12px;font-weight:600" class="pill">${escapeHtml(input.workspaceName)}</span>`
    : "";
  const contextLine = context.length
    ? `<div style="margin-top:10px;font-size:13px;color:${COLORS.muted}" class="muted">${escapeHtml(context.join(" · "))}</div>`
    : "";
  const year = (input.now ?? new Date()).getFullYear();
  const host = appUrl.replace(/^https?:\/\//, "");
  const sender = input.workspaceName
    ? `Thư được gửi thay mặt <strong>${escapeHtml(input.workspaceName)}</strong> qua ${EMAIL_BRAND}.<br>`
    : "";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(subject)}</title>
<style>
  @media (prefers-color-scheme: dark) {
    .page { background:#0f1513 !important; }
    .card { background:#18201d !important; border-color:#26322d !important; }
    .panel { background:#1f2a26 !important; }
    .ink { color:#e8eeeb !important; }
    .muted { color:#9aa6a1 !important; }
    .pill { background:#1e3a31 !important; color:#6fd3ae !important; }
    .rule { border-color:#26322d !important; }
    .link { color:#6fd3ae !important; }
  }
  @media (max-width: 620px) {
    .shell { padding:16px 10px !important; }
    .body { padding:24px 20px !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:${COLORS.page}" class="page">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader(paragraphs))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.page}" class="page">
<tr><td align="center" style="padding:32px 16px" class="shell">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'PingFang SC','Microsoft YaHei',sans-serif">
    <tr><td style="padding:0 4px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="middle">
          <a href="${escapeHtml(appUrl)}" style="text-decoration:none">
            <img src="${escapeHtml(appUrl)}/brand/logo-compact.png" width="40" height="40" alt="${EMAIL_BRAND}" style="display:inline-block;vertical-align:middle;border:0;border-radius:10px">
            <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-size:20px;font-weight:700;color:${COLORS.ink};letter-spacing:-.01em" class="ink">${EMAIL_BRAND}</span>
          </a>
        </td>
        <td valign="middle" align="right">${workspace}</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;overflow:hidden" class="card">
      <div style="height:4px;background:${COLORS.primary};line-height:4px;font-size:0">&nbsp;</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr><td style="padding:32px 36px" class="body">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr><td style="padding:0 0 22px">
              <h1 style="margin:0;font-size:22px;line-height:1.35;font-weight:700;color:${COLORS.ink}" class="ink">${escapeHtml(titleMain)}</h1>
              ${titleSecondary ? `<div style="margin-top:4px;font-size:15px;color:${COLORS.muted}" class="muted">${escapeHtml(titleSecondary)}</div>` : ""}
              ${contextLine}
            </td></tr>
            ${greeting}
            ${blocks}
          </table>
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 8px 0;font-size:12px;line-height:1.7;color:${COLORS.muted};text-align:center" class="muted">
      ${sender}Đây là email tự động, vui lòng không trả lời. / 此邮件由系统自动发送，请勿回复。<br>
      ${input.securityNote ? "Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email; tài khoản của bạn vẫn an toàn. / 如非本人操作，请忽略此邮件。<br>" : ""}
      <span style="display:inline-block;margin-top:8px">© ${year} ${EMAIL_BRAND} · <a href="${escapeHtml(appUrl)}" style="color:${COLORS.muted}" class="muted">${escapeHtml(host)}</a></span>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
