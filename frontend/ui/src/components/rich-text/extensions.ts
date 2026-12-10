import { mergeAttributes, Node, type Extensions } from "@tiptap/core";
import { Highlight } from "@tiptap/extension-highlight";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import { TextStyle } from "@tiptap/extension-text-style";
import { Placeholder } from "@tiptap/extensions";
import { StarterKit } from "@tiptap/starter-kit";
import {
  journalColors,
  journalFontSizes,
  safeLinkHref,
  type JournalColor,
  type JournalFontSize,
} from "@qllh/domain";
import { cn } from "../../lib/utils";
import {
  RICH_TEXT_COLOR_CLASS,
  RICH_TEXT_FONT_SIZE_CLASS,
  RICH_TEXT_HIGHLIGHT_BASE,
  RICH_TEXT_HIGHLIGHT_CLASS,
} from "./styles";

/*
 * Extension Tiptap khớp đúng schema `m04-journal.ts`: thuộc tính mark là token
 * (textStyle.color, textStyle.fontSize, highlight.color), không phải mã màu hay
 * style inline; ảnh chỉ lưu `imageId` (+ alt), không bao giờ lưu URL.
 */

function asColor(value: unknown): JournalColor | null {
  return typeof value === "string" &&
    (journalColors as readonly string[]).includes(value)
    ? (value as JournalColor)
    : null;
}

function asFontSize(value: unknown): JournalFontSize | null {
  return typeof value === "string" &&
    (journalFontSizes as readonly string[]).includes(value)
    ? (value as JournalFontSize)
    : null;
}

/** textStyle với `color`/`fontSize` là token; HTML dán vào có style lạ bị bỏ. */
export const JournalTextStyle = TextStyle.extend({
  parseHTML() {
    return [
      {
        tag: "span",
        consuming: false,
        getAttrs: (element) =>
          asColor(element.getAttribute("data-color")) ||
          asFontSize(element.getAttribute("data-font-size"))
            ? {}
            : false,
      },
    ];
  },
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => asColor(element.getAttribute("data-color")),
        renderHTML: (attributes) => {
          const color = asColor(attributes.color);
          return color
            ? { "data-color": color, class: RICH_TEXT_COLOR_CLASS[color] }
            : {};
        },
      },
      fontSize: {
        default: null,
        parseHTML: (element) =>
          asFontSize(element.getAttribute("data-font-size")),
        renderHTML: (attributes) => {
          const size = asFontSize(attributes.fontSize);
          return size
            ? {
                "data-font-size": size,
                class: RICH_TEXT_FONT_SIZE_CLASS[size],
              }
            : {};
        },
      },
    };
  },
});

/** Tô nền với màu token (mặc định vàng); không nhận màu tự do từ HTML dán vào. */
export const JournalHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: "yellow",
        parseHTML: (element) =>
          asColor(element.getAttribute("data-color")) ?? "yellow",
        renderHTML: (attributes) => {
          const color = asColor(attributes.color) ?? "yellow";
          return {
            "data-color": color,
            class: cn(
              RICH_TEXT_HIGHLIGHT_BASE,
              RICH_TEXT_HIGHLIGHT_CLASS[color],
            ),
          };
        },
      },
    };
  },
  addKeyboardShortcuts() {
    return {
      "Mod-Shift-h": () =>
        this.editor.commands.toggleHighlight({ color: "yellow" }),
    };
  },
});

export type ImageResolverRef = {
  current: {
    resolveImageSrc: (imageId: string) => string | null;
    unavailableLabel: string;
  };
  /** Node view ảnh đang hiển thị; gọi lại khi hàm lấy URL ảnh đổi. */
  listeners: Set<() => void>;
};

const IMAGE_ID = /^[a-z0-9]{8,40}$/i;

/**
 * Ảnh nhật ký: chỉ `imageId` + `alt`. HTML dán vào chỉ nhận `<img
 * data-image-id>` (sao chép trong chính editor); `<img src>` từ trang ngoài
 * không khớp quy tắc nào nên bị bỏ (editor báo riêng qua `onPasteExternalImage`).
 */
export function createJournalImage(resolver: ImageResolverRef) {
  return Node.create({
    name: "image",
    group: "block",
    atom: true,
    draggable: true,
    selectable: true,
    addAttributes() {
      return {
        imageId: {
          default: null,
          parseHTML: (element) => {
            const value = element.getAttribute("data-image-id");
            return value && IMAGE_ID.test(value) ? value : null;
          },
          renderHTML: (attributes) => ({
            "data-image-id": attributes.imageId,
          }),
        },
        alt: {
          default: null,
          parseHTML: (element) => element.getAttribute("alt") || null,
          renderHTML: (attributes) =>
            attributes.alt ? { alt: attributes.alt } : {},
        },
      };
    },
    parseHTML() {
      return [
        {
          tag: "img[data-image-id]",
          getAttrs: (element) =>
            IMAGE_ID.test(element.getAttribute("data-image-id") ?? "")
              ? null
              : false,
        },
      ];
    },
    renderHTML({ HTMLAttributes }) {
      // Không ghi `src`: bản sao HTML (copy) không mang URL tệp.
      return ["img", mergeAttributes(HTMLAttributes)];
    },
    addNodeView() {
      return ({ node }) => {
        const dom = document.createElement("figure");
        dom.className =
          "my-3 flex justify-center rounded-lg [&.ProseMirror-selectednode]:ring-2 [&.ProseMirror-selectednode]:ring-ring";
        const render = (imageId: string, alt: string) => {
          dom.setAttribute("data-image-id", imageId);
          dom.replaceChildren();
          const src = imageId
            ? resolver.current.resolveImageSrc(imageId)
            : null;
          if (src) {
            const img = document.createElement("img");
            img.src = src;
            img.alt = alt;
            img.draggable = false;
            img.className =
              "h-auto max-h-[60vh] max-w-full rounded-lg border object-contain";
            dom.appendChild(img);
          } else {
            const box = document.createElement("div");
            box.className =
              "flex min-h-32 w-full items-center justify-center rounded-lg border border-dashed bg-muted/40 p-4 text-center text-sm text-muted-foreground";
            box.textContent = alt || resolver.current.unavailableLabel;
            dom.appendChild(box);
          }
        };
        let current = node;
        const refresh = () =>
          render(
            String(current.attrs.imageId ?? ""),
            String(current.attrs.alt ?? ""),
          );
        refresh();
        resolver.listeners.add(refresh);
        return {
          dom,
          update: (updated) => {
            if (updated.type.name !== "image") return false;
            current = updated;
            refresh();
            return true;
          },
          destroy: () => {
            resolver.listeners.delete(refresh);
          },
        };
      };
    },
  });
}

export function journalExtensions({
  resolver,
  placeholder,
}: {
  resolver: ImageResolverRef;
  placeholder?: string;
}): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [2, 3, 4] },
      code: false,
      codeBlock: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        defaultProtocol: "https",
        protocols: ["https", "mailto"],
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
        isAllowedUri: (url) => safeLinkHref(url) !== null,
        shouldAutoLink: (url) => safeLinkHref(url) !== null,
      },
    }),
    JournalTextStyle,
    JournalHighlight.configure({ multicolor: true }),
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    createJournalImage(resolver),
    Placeholder.configure({
      placeholder: placeholder ?? "",
      showOnlyWhenEditable: true,
    }),
  ];
}
