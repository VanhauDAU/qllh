import * as React from "react";
import { ImageOff } from "lucide-react";
import {
  journalColors,
  journalFontSizes,
  normalizeJournalContent,
  safeLinkHref,
  type JournalColor,
  type JournalFontSize,
  type JournalMark,
  type JournalNode,
} from "@qllh/domain";
import { cn } from "../../lib/utils";
import {
  RICH_TEXT_COLOR_CLASS,
  RICH_TEXT_FONT_SIZE_CLASS,
  RICH_TEXT_HIGHLIGHT_BASE,
  RICH_TEXT_HIGHLIGHT_CLASS,
  RICH_TEXT_PROSE_CLASS,
  RICH_TEXT_TABLE_WRAP_CLASS,
} from "./styles";

/*
 * Renderer nội dung nhật ký: JSON (ProseMirror) → phần tử React. Thuần, không
 * Tiptap, không hook, không HTML thô — dùng được trong server component, ở màn
 * học viên, xem trước và bản in (thiết kế M04 mục 8.10, 12.1).
 *
 * An toàn: nội dung luôn qua `normalizeJournalContent` (allowlist) trước khi
 * vẽ, rồi renderer chỉ biết các node/mark trong allowlist; node lạ chỉ còn chữ.
 * Văn bản đi qua React nên luôn được escape; liên kết kiểm lại `safeLinkHref`.
 */

export type RichTextViewProps = {
  /** JSON nội dung (đã hoặc chưa chuẩn hóa). */
  content: unknown;
  /** URL hiển thị của ảnh theo `imageId`; trả null khi chưa có/không được xem. */
  resolveImageSrc: (imageId: string) => string | null;
  /** Chú thích cho ảnh không hiển thị được (đã dịch). */
  imageUnavailableLabel?: string;
  className?: string;
};

function isColor(value: unknown): value is JournalColor {
  return (
    typeof value === "string" &&
    (journalColors as readonly string[]).includes(value)
  );
}

function isFontSize(value: unknown): value is JournalFontSize {
  return (
    typeof value === "string" &&
    (journalFontSizes as readonly string[]).includes(value)
  );
}

type Context = {
  resolveImageSrc: RichTextViewProps["resolveImageSrc"];
  imageUnavailableLabel?: string;
};

function wrapMark(mark: JournalMark, child: React.ReactNode, key: number) {
  switch (mark.type) {
    case "bold":
      return <strong key={key}>{child}</strong>;
    case "italic":
      return <em key={key}>{child}</em>;
    case "underline":
      return (
        <u key={key} className="underline-offset-2">
          {child}
        </u>
      );
    case "strike":
      return <s key={key}>{child}</s>;
    case "link": {
      const href = safeLinkHref(mark.attrs?.href);
      if (!href) return child;
      return (
        <a key={key} href={href} target="_blank" rel="noopener noreferrer">
          {child}
        </a>
      );
    }
    case "textStyle": {
      const color = isColor(mark.attrs?.color) ? mark.attrs.color : null;
      const size = isFontSize(mark.attrs?.fontSize)
        ? mark.attrs.fontSize
        : null;
      if (!color && !size) return child;
      return (
        <span
          key={key}
          data-color={color ?? undefined}
          className={cn(
            color && RICH_TEXT_COLOR_CLASS[color],
            size && RICH_TEXT_FONT_SIZE_CLASS[size],
          )}
        >
          {child}
        </span>
      );
    }
    case "highlight": {
      const color = isColor(mark.attrs?.color) ? mark.attrs.color : "yellow";
      return (
        <mark
          key={key}
          data-color={color}
          className={cn(
            RICH_TEXT_HIGHLIGHT_BASE,
            RICH_TEXT_HIGHLIGHT_CLASS[color],
          )}
        >
          {child}
        </mark>
      );
    }
    default:
      return child;
  }
}

function renderText(text: string, marks: JournalMark[] | undefined) {
  let node: React.ReactNode = text;
  // Mark trong (bold, màu…) bọc trước, liên kết bọc ngoài cùng.
  const ordered = [...(marks ?? [])].sort(
    (a, b) => Number(a.type === "link") - Number(b.type === "link"),
  );
  ordered.forEach((mark, index) => {
    node = wrapMark(mark, node, index);
  });
  return node;
}

function children(node: JournalNode, context: Context) {
  if (!("content" in node) || !Array.isArray(node.content)) return null;
  return node.content.map((child, index) => (
    <React.Fragment key={index}>{renderNode(child, context)}</React.Fragment>
  ));
}

function cellSpan(node: JournalNode) {
  const attrs = "attrs" in node ? (node.attrs as Record<string, unknown>) : {};
  const colSpan =
    typeof attrs?.colspan === "number" && attrs.colspan > 1
      ? attrs.colspan
      : undefined;
  const rowSpan =
    typeof attrs?.rowspan === "number" && attrs.rowspan > 1
      ? attrs.rowspan
      : undefined;
  return { colSpan, rowSpan };
}

function RichTextImage({
  imageId,
  alt,
  context,
}: {
  imageId: string;
  alt: string;
  context: Context;
}) {
  const src = context.resolveImageSrc(imageId);
  if (!src)
    return (
      <figure
        className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/40 p-4 text-center text-sm text-muted-foreground"
        data-image-id={imageId}
      >
        <ImageOff aria-hidden className="size-6" />
        <figcaption>{alt || context.imageUnavailableLabel}</figcaption>
      </figure>
    );
  return (
    <figure className="flex justify-center" data-image-id={imageId}>
      {/* Ảnh đi qua route tệp có kiểm quyền; không dùng next/image để giữ renderer thuần. */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="h-auto max-h-[70vh] max-w-full rounded-lg border object-contain"
      />
    </figure>
  );
}

function renderNode(node: JournalNode, context: Context): React.ReactNode {
  switch (node.type) {
    case "text":
      return renderText(node.text, node.marks);
    case "hardBreak":
      return <br />;
    case "paragraph":
      return <p>{children(node, context)}</p>;
    case "heading": {
      const level = node.attrs?.level;
      if (level === 3) return <h3>{children(node, context)}</h3>;
      if (level === 4) return <h4>{children(node, context)}</h4>;
      return <h2>{children(node, context)}</h2>;
    }
    case "bulletList":
      return <ul>{children(node, context)}</ul>;
    case "orderedList": {
      const start = node.attrs?.start;
      return (
        <ol start={typeof start === "number" && start > 1 ? start : undefined}>
          {children(node, context)}
        </ol>
      );
    }
    case "listItem":
      return <li>{children(node, context)}</li>;
    case "blockquote":
      return <blockquote>{children(node, context)}</blockquote>;
    case "horizontalRule":
      return <hr />;
    case "table":
      return (
        <div className={RICH_TEXT_TABLE_WRAP_CLASS}>
          <table>
            <tbody>{children(node, context)}</tbody>
          </table>
        </div>
      );
    case "tableRow":
      return <tr>{children(node, context)}</tr>;
    case "tableHeader":
      return (
        <th scope="col" {...cellSpan(node)}>
          {children(node, context)}
        </th>
      );
    case "tableCell":
      return <td {...cellSpan(node)}>{children(node, context)}</td>;
    case "image":
      return (
        <RichTextImage
          imageId={node.attrs.imageId}
          alt={node.attrs.alt ?? ""}
          context={context}
        />
      );
    case "doc":
      return children(node, context);
    default:
      // Không bao giờ tới đây sau chuẩn hóa; phòng thủ: chỉ giữ phần chữ con.
      return children(node as JournalNode, context);
  }
}

/** Hiển thị nội dung nhật ký (chỉ đọc) — học viên, xem trước, bản in. */
export function RichTextView({
  content,
  resolveImageSrc,
  imageUnavailableLabel,
  className,
}: RichTextViewProps) {
  const doc = normalizeJournalContent(content).content;
  return (
    <div className={cn(RICH_TEXT_PROSE_CLASS, className)}>
      {children(doc, { resolveImageSrc, imageUnavailableLabel })}
    </div>
  );
}
