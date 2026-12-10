import type { JournalColor, JournalFontSize } from "@qllh/domain";

/*
 * Lớp CSS dùng chung cho RichTextView (JSON → React) và RichTextEditor
 * (Tiptap): nội dung trông giống hệt nhau khi soạn, xem trước và khi học viên
 * đọc. Màu là token của design system (JOURNAL-011), không phải mã màu tự do;
 * mỗi token có biến thể Sáng/Tối đủ tương phản. Chuỗi lớp viết nguyên văn để
 * Tailwind quét được.
 */

/** Màu chữ theo token. */
export const RICH_TEXT_COLOR_CLASS: Record<JournalColor, string> = {
  gray: "text-zinc-500 dark:text-zinc-400",
  red: "text-red-700 dark:text-red-400",
  orange: "text-orange-700 dark:text-orange-400",
  yellow: "text-yellow-700 dark:text-yellow-300",
  green: "text-green-700 dark:text-green-400",
  teal: "text-teal-700 dark:text-teal-300",
  blue: "text-blue-700 dark:text-blue-400",
  purple: "text-purple-700 dark:text-purple-400",
  pink: "text-pink-700 dark:text-pink-400",
};

/** Màu nền (tô sáng) theo token; chữ giữ màu thường nên luôn đọc được. */
export const RICH_TEXT_HIGHLIGHT_CLASS: Record<JournalColor, string> = {
  gray: "bg-zinc-200 dark:bg-zinc-500/30",
  red: "bg-red-100 dark:bg-red-500/25",
  orange: "bg-orange-100 dark:bg-orange-500/25",
  yellow: "bg-yellow-100 dark:bg-yellow-400/25",
  green: "bg-green-100 dark:bg-green-500/25",
  teal: "bg-teal-100 dark:bg-teal-400/25",
  blue: "bg-blue-100 dark:bg-blue-500/25",
  purple: "bg-purple-100 dark:bg-purple-500/25",
  pink: "bg-pink-100 dark:bg-pink-500/25",
};

/** Ô màu mẫu trong bảng chọn màu của thanh công cụ. */
export const RICH_TEXT_SWATCH_CLASS: Record<JournalColor, string> = {
  gray: "bg-zinc-500",
  red: "bg-red-600",
  orange: "bg-orange-500",
  yellow: "bg-yellow-400",
  green: "bg-green-600",
  teal: "bg-teal-500",
  blue: "bg-blue-600",
  purple: "bg-purple-600",
  pink: "bg-pink-500",
};

export const RICH_TEXT_FONT_SIZE_CLASS: Record<JournalFontSize, string> = {
  sm: "text-[0.875em]",
  lg: "text-[1.25em]",
  xl: "text-[1.5em] leading-snug",
};

export const RICH_TEXT_HIGHLIGHT_BASE =
  "rounded-[0.2em] px-[0.1em] text-inherit [box-decoration-break:clone]";

/**
 * Khung chữ: font Latin/Việt trước, chữ Hán dùng Noto Sans SC rồi font hệ
 * thống; dòng cao để Pinyin có dấu thanh và chữ Hán không dính nhau. Không
 * tự in nghiêng giả cho chữ Hán (font-synthesis-style), in ấn gọn gàng.
 */
export const RICH_TEXT_PROSE_CLASS = [
  "rich-text min-w-0 text-base leading-[1.8] break-words text-foreground",
  "[font-family:'Noto_Sans','Noto_Sans_SC','PingFang_SC','Hiragino_Sans_GB','Microsoft_YaHei',system-ui,sans-serif]",
  "[font-synthesis-style:none] [font-variant-east-asian:normal]",
  "[&>*+*]:mt-3 [&_p]:min-h-[1.8em]",
  "[&_h2]:mt-6 [&_h2]:text-xl [&_h2]:leading-snug [&_h2]:font-semibold",
  "[&_h3]:mt-5 [&_h3]:text-lg [&_h3]:leading-snug [&_h3]:font-semibold",
  "[&_h4]:mt-4 [&_h4]:text-base [&_h4]:leading-snug [&_h4]:font-semibold",
  "[&>h2:first-child]:mt-0 [&>h3:first-child]:mt-0 [&>h4:first-child]:mt-0",
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:pl-1 [&_li+li]:mt-1 [&_li>*+*]:mt-1",
  "[&_blockquote]:border-l-4 [&_blockquote]:border-primary/40 [&_blockquote]:bg-muted/40 [&_blockquote]:py-1 [&_blockquote]:pr-3 [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground [&_blockquote>*+*]:mt-2",
  "[&_hr]:my-6 [&_hr]:border-t [&_hr]:border-border",
  "[&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_a]:break-all",
  "[&_table]:w-full [&_table]:border-collapse [&_table]:text-[0.95em]",
  "[&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:align-top [&_th]:font-semibold",
  "[&_td>*+*]:mt-2 [&_th>*+*]:mt-2",
  "[&_strong]:font-semibold",
  "print:text-black print:[&_a]:text-black print:[&_blockquote]:bg-transparent print:[&_tr]:break-inside-avoid print:[&_figure]:break-inside-avoid",
].join(" ");

/** Bảng có thể rộng hơn màn hình điện thoại: cuộn ngang trong khung riêng. */
export const RICH_TEXT_TABLE_WRAP_CLASS =
  "max-w-full overflow-x-auto rounded-lg [contain:inline-size] print:overflow-visible print:[contain:none]";
