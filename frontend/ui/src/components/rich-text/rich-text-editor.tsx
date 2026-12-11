"use client";

import * as React from "react";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
} from "@tiptap/react";
import {
  Baseline,
  Bold,
  Check,
  ChevronDown,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Redo2,
  Strikethrough,
  Table2,
  Type,
  Underline,
  Undo2,
} from "lucide-react";
import {
  journalColors,
  normalizeJournalContent,
  safeLinkHref,
  type JournalColor,
  type JournalDoc,
  type JournalFontSize,
} from "@qllh/domain";
import type { EditorView } from "@tiptap/pm/view";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { cn } from "../../lib/utils";
import { Button } from "../button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../dropdown-menu";
import { Input } from "../input";
import { journalExtensions, type ImageResolverRef } from "./extensions";
import { stripExternalImages } from "./paste";
import {
  RICH_TEXT_HIGHLIGHT_CLASS,
  RICH_TEXT_PROSE_CLASS,
  RICH_TEXT_SWATCH_CLASS,
} from "./styles";

/** Chuỗi giao diện (đã dịch) — package ui không tự đọc i18n. */
export type RichTextEditorLabels = {
  /** Tên vùng soạn cho trình đọc màn hình. */
  editor: string;
  toolbar: string;
  blockType: string;
  paragraph: string;
  heading2: string;
  heading3: string;
  heading4: string;
  bold: string;
  italic: string;
  underline: string;
  strike: string;
  textColor: string;
  highlight: string;
  colorDefault: string;
  highlightNone: string;
  colors: Record<JournalColor, string>;
  fontSize: string;
  fontSizeSmall: string;
  fontSizeNormal: string;
  fontSizeLarge: string;
  fontSizeXLarge: string;
  bulletList: string;
  orderedList: string;
  table: string;
  tableInsert: string;
  tableAddRow: string;
  tableAddColumn: string;
  tableDeleteRow: string;
  tableDeleteColumn: string;
  tableDelete: string;
  blockquote: string;
  horizontalRule: string;
  link: string;
  linkTitle: string;
  linkDescription: string;
  linkUrl: string;
  linkInvalid: string;
  linkApply: string;
  linkRemove: string;
  cancel: string;
  close: string;
  image: string;
  imageUploading: string;
  imageUploadFailed: string;
  imageRetry: string;
  imageRemove: string;
  imageUnavailable: string;
  undo: string;
  redo: string;
};

export type RichTextEditorProps = {
  value: JournalDoc | unknown;
  /** Nội dung đã chuẩn hóa đúng schema `m04-journal.ts`; `removed` ≠ rỗng khi vừa bỏ định dạng không hỗ trợ. */
  onChange: (content: JournalDoc, info: { removed: string[] }) => void;
  /** Tải ảnh (nút chèn ảnh, dán, kéo thả) → `{ imageId }`; null khi không tải được. */
  onImageUpload?: (
    file: File,
    onProgress?: (percent: number) => void,
  ) => Promise<{ imageId: string } | null>;
  /** Ảnh dán từ trang ngoài: không tự tải; editor bỏ ảnh và báo `src` để giao diện nhắc tải lên. */
  onPasteExternalImage?: (src: string) => void;
  resolveImageSrc: (imageId: string) => string | null;
  readOnly?: boolean;
  labels: RichTextEditorLabels;
  placeholder?: string;
  className?: string;
  /** Lớp cho thanh công cụ (ví dụ `top-16` để dính dưới header trang). */
  toolbarClassName?: string;
  id?: string;
  "aria-describedby"?: string;
};

const IMAGE_ACCEPT = ".jpg,.jpeg,.png,.webp,.gif";
const uploadPluginKey = new PluginKey<DecorationSet>(
  "m04-image-upload-placeholder",
);
type UploadDecorationAction =
  { add: { id: string; pos: number; dom: HTMLElement } } | { remove: string };

const ITEM_CLASS =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-md text-foreground/80 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-accent aria-pressed:text-accent-foreground aria-expanded:bg-muted md:size-9 [&_svg]:size-[18px]";

const EDITOR_CLASS = cn(
  RICH_TEXT_PROSE_CLASS,
  "min-h-56 px-4 py-3 outline-none md:px-5",
  "[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-muted-foreground [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]",
  "[&_.tableWrapper]:max-w-full [&_.tableWrapper]:overflow-x-auto [&_.tableWrapper]:[contain:inline-size] [&_.selectedCell]:bg-primary/10",
  "[&_hr.ProseMirror-selectednode]:ring-2 [&_hr.ProseMirror-selectednode]:ring-ring",
);

function ToolbarButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      data-rte-item=""
      className={ITEM_CLASS}
      aria-label={label}
      title={label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      disabled={disabled}
      // Giữ vùng chọn trong editor khi bấm chuột.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ToolbarMenu({
  label,
  disabled,
  trigger,
  wide,
  grid,
  children,
}: {
  label: string;
  disabled?: boolean;
  trigger: React.ReactNode;
  wide?: boolean;
  grid?: boolean;
  children: React.ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-rte-item=""
        aria-label={label}
        title={label}
        disabled={disabled}
        className={cn(ITEM_CLASS, wide && "w-auto gap-1 px-2 md:w-auto")}
      >
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className={cn(
          "w-auto min-w-44",
          grid && "grid min-w-0 grid-cols-5 gap-1 p-2",
        )}
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Separator() {
  return <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-border" />;
}

type ToolbarState = {
  block: "paragraph" | 2 | 3 | 4;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  color: JournalColor | null;
  highlight: JournalColor | null;
  fontSize: JournalFontSize | null;
  bulletList: boolean;
  orderedList: boolean;
  blockquote: boolean;
  link: boolean;
  inTable: boolean;
  canUndo: boolean;
  canRedo: boolean;
};

function readState(editor: Editor | null): ToolbarState | null {
  if (!editor) return null;
  const textStyle = editor.getAttributes("textStyle");
  const highlight = editor.isActive("highlight")
    ? (editor.getAttributes("highlight").color as JournalColor | null)
    : null;
  return {
    block: editor.isActive("heading", { level: 2 })
      ? 2
      : editor.isActive("heading", { level: 3 })
        ? 3
        : editor.isActive("heading", { level: 4 })
          ? 4
          : "paragraph",
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    underline: editor.isActive("underline"),
    strike: editor.isActive("strike"),
    color: (textStyle.color as JournalColor | null) ?? null,
    highlight: highlight ?? null,
    fontSize: (textStyle.fontSize as JournalFontSize | null) ?? null,
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    link: editor.isActive("link"),
    inTable: editor.isActive("table"),
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
  };
}

/** Lấy tệp ảnh trong clipboard/kéo thả. */
function imageFiles(list: FileList | null | undefined) {
  return Array.from(list ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
}

/**
 * Trình soạn nội dung nhật ký (Tiptap). Chỉ chạy phía client — nạp bằng
 * `next/dynamic` với `ssr: false`. Mỗi lần đổi phát ra JSON đã chuẩn hóa theo
 * allowlist nên dữ liệu lưu luôn khớp schema; ảnh chỉ mang `imageId`.
 */
export function RichTextEditor({
  value,
  onChange,
  onImageUpload,
  onPasteExternalImage,
  resolveImageSrc,
  readOnly = false,
  labels,
  placeholder,
  className,
  toolbarClassName,
  id,
  "aria-describedby": describedBy,
}: RichTextEditorProps) {
  const callbacks = React.useRef({
    onChange,
    onImageUpload,
    onPasteExternalImage,
  });
  const resolver = React.useRef<ImageResolverRef>({
    current: { resolveImageSrc, unavailableLabel: labels.imageUnavailable },
    listeners: new Set(),
  });
  const lastEmitted = React.useRef<string | null>(null);
  const fileInput = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(0);
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkValue, setLinkValue] = React.useState("");
  const [linkError, setLinkError] = React.useState(false);
  const linkInputId = React.useId();
  const linkErrorId = React.useId();

  React.useLayoutEffect(() => {
    callbacks.current = { onChange, onImageUpload, onPasteExternalImage };
  });

  React.useLayoutEffect(() => {
    const ref = resolver.current;
    ref.current = {
      resolveImageSrc,
      unavailableLabel: labels.imageUnavailable,
    };
    ref.listeners.forEach((refresh) => refresh());
  }, [resolveImageSrc, labels.imageUnavailable]);

  const editorRef = React.useRef<Editor | null>(null);

  const uploadImages = React.useCallback(
    async (files: File[], position?: number) => {
      const upload = callbacks.current.onImageUpload;
      if (!upload || !files.length) return;
      const editor = editorRef.current;
      if (!editor || editor.isDestroyed) return;
      setUploading((count) => count + files.length);
      let insertAt = position ?? editor.state.selection.from;
      for (const file of files) {
        const id = crypto.randomUUID();
        const dom = document.createElement("div");
        dom.className =
          "my-3 flex min-h-28 w-full flex-col justify-center gap-2 rounded-lg border border-dashed bg-muted/40 p-4 text-sm text-foreground";
        dom.setAttribute("role", "status");
        dom.setAttribute("aria-live", "polite");
        dom.setAttribute("data-upload-placeholder", id);
        const title = document.createElement("span");
        title.className = "truncate font-medium";
        title.textContent = file.name;
        const status = document.createElement("span");
        status.textContent = `${labels.imageUploading} 0%`;
        const progress = document.createElement("progress");
        progress.max = 100;
        progress.value = 0;
        progress.className = "h-2 w-full accent-primary";
        dom.append(title, status, progress);
        const remove = () => {
          const current = editorRef.current;
          if (current && !current.isDestroyed)
            current.view.dispatch(
              current.state.tr.setMeta(uploadPluginKey, {
                remove: id,
              } satisfies UploadDecorationAction),
            );
        };
        const run = async () => {
          status.textContent = `${labels.imageUploading} 0%`;
          progress.value = 0;
          progress.hidden = false;
          dom.querySelector("[data-upload-actions]")?.remove();
          let result: { imageId: string } | null = null;
          try {
            result =
              (await callbacks.current.onImageUpload?.(file, (percent) => {
                progress.value = Math.max(0, Math.min(100, percent));
                status.textContent = `${labels.imageUploading} ${progress.value}%`;
              })) ?? null;
          } catch {
            result = null;
          }
          setUploading((count) => Math.max(0, count - 1));
          const current = editorRef.current;
          if (!current || current.isDestroyed) return;
          const placeholder = uploadPluginKey
            .getState(current.state)
            ?.find()
            .find((item) => item.spec.id === id);
          if (!placeholder) return;
          if (result?.imageId) {
            const at = placeholder.from;
            remove();
            current.commands.insertContentAt(at, {
              type: "image",
              attrs: { imageId: result.imageId },
            });
            return;
          }
          status.textContent = labels.imageUploadFailed;
          progress.hidden = true;
          const actions = document.createElement("div");
          actions.dataset.uploadActions = "";
          actions.className = "flex flex-wrap gap-2";
          const retry = document.createElement("button");
          retry.type = "button";
          retry.textContent = labels.imageRetry;
          retry.className =
            "min-h-11 rounded-md border px-3 text-primary focus-visible:outline-2 focus-visible:outline-primary";
          retry.onclick = () => {
            setUploading((count) => count + 1);
            void run();
          };
          const dismiss = document.createElement("button");
          dismiss.type = "button";
          dismiss.textContent = labels.imageRemove;
          dismiss.className =
            "min-h-11 rounded-md border px-3 focus-visible:outline-2 focus-visible:outline-primary";
          dismiss.onclick = remove;
          actions.append(retry, dismiss);
          dom.append(actions);
        };
        const at = Math.min(insertAt, editor.state.doc.content.size);
        editor.view.dispatch(
          editor.state.tr.setMeta(uploadPluginKey, {
            add: { id, pos: at, dom },
          } satisfies UploadDecorationAction),
        );
        void run();
        insertAt = at;
      }
    },
    [
      labels.imageUploading,
      labels.imageUploadFailed,
      labels.imageRetry,
      labels.imageRemove,
    ],
  );

  // Tạo một lần: useEditor so sánh tùy chọn mỗi lần render.
  const [initialContent] = React.useState(
    () => normalizeJournalContent(value).content,
  );
  const [extensions] = React.useState(() =>
    journalExtensions({ resolver: resolver.current, placeholder }),
  );
  const editorProps = React.useMemo(
    () => ({
      attributes: {
        class: EDITOR_CLASS,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": labels.editor,
        ...(id ? { id } : {}),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
      },
      transformPastedHTML: (html: string) => {
        const { html: cleaned, sources } = stripExternalImages(html);
        for (const src of sources)
          callbacks.current.onPasteExternalImage?.(src);
        return cleaned;
      },
      handlePaste: (_view: unknown, event: ClipboardEvent) => {
        const files = imageFiles(event.clipboardData?.files);
        if (!files.length) return false;
        if (callbacks.current.onImageUpload) void uploadImages(files);
        return true;
      },
      handleDrop: (
        view: EditorView,
        event: DragEvent,
        _slice: unknown,
        moved: boolean,
      ) => {
        if (moved) return false;
        const files = imageFiles(event.dataTransfer?.files);
        if (!files.length) return false;
        event.preventDefault();
        const position = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        })?.pos;
        if (callbacks.current.onImageUpload) void uploadImages(files, position);
        return true;
      },
    }),
    [labels.editor, id, describedBy, uploadImages],
  );

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions,
    content: initialContent,
    editorProps,
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
      created.registerPlugin(
        new Plugin({
          key: uploadPluginKey,
          state: {
            init: () => DecorationSet.empty,
            apply(tr, previous) {
              let next = previous.map(tr.mapping, tr.doc);
              const action = tr.getMeta(uploadPluginKey) as
                UploadDecorationAction | undefined;
              if (action && "add" in action)
                next = next.add(tr.doc, [
                  Decoration.widget(action.add.pos, action.add.dom, {
                    id: action.add.id,
                    side: 1,
                  }),
                ]);
              if (action && "remove" in action)
                next = next.remove(
                  next.find().filter((item) => item.spec.id === action.remove),
                );
              return next;
            },
          },
          props: { decorations: (state) => uploadPluginKey.getState(state) },
        }),
      );
      lastEmitted.current = JSON.stringify(
        normalizeJournalContent(created.getJSON()).content,
      );
    },
    onUpdate: ({ editor: updated }) => {
      const { content, removed } = normalizeJournalContent(updated.getJSON());
      const json = JSON.stringify(content);
      if (json === lastEmitted.current && !removed.length) return;
      lastEmitted.current = json;
      callbacks.current.onChange(content, { removed });
    },
  });

  React.useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Nội dung đổi từ ngoài (tải bản mới, khôi phục): thay toàn bộ, không phát onChange.
  React.useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const next = normalizeJournalContent(value).content;
    const json = JSON.stringify(next);
    if (json === lastEmitted.current) return;
    lastEmitted.current = json;
    editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, value]);

  React.useEffect(() => {
    if (editor && !editor.isDestroyed) editor.setEditable(!readOnly);
  }, [editor, readOnly]);

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => readState(e),
  });
  const disabled = readOnly || !editor;

  const chain = () => editor!.chain().focus();

  function openLink() {
    if (!editor) return;
    setLinkValue((editor.getAttributes("link").href as string) ?? "");
    setLinkError(false);
    setLinkOpen(true);
  }

  function applyLink(event: React.FormEvent) {
    event.preventDefault();
    if (!editor) return;
    const href = safeLinkHref(linkValue);
    if (!href) {
      setLinkError(true);
      return;
    }
    const { empty } = editor.state.selection;
    if (empty && !editor.isActive("link"))
      chain()
        .insertContent({
          type: "text",
          text: linkValue.trim(),
          marks: [{ type: "link", attrs: { href } }],
        })
        .run();
    else chain().extendMarkRange("link").setLink({ href }).run();
    setLinkOpen(false);
  }

  function removeLink() {
    if (!editor) return;
    chain().extendMarkRange("link").unsetLink().run();
    setLinkOpen(false);
  }

  function setColor(color: JournalColor | null) {
    chain().setMark("textStyle", { color }).removeEmptyTextStyle().run();
  }

  function setFontSize(fontSize: JournalFontSize | null) {
    chain().setMark("textStyle", { fontSize }).removeEmptyTextStyle().run();
  }

  function setHighlight(color: JournalColor | null) {
    if (color) chain().setHighlight({ color }).run();
    else chain().unsetHighlight().run();
  }

  /** Mũi tên trái/phải di chuyển giữa các nút (mẫu thanh công cụ WAI-ARIA). */
  function onToolbarKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        "[data-rte-item]:not([disabled])",
      ),
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) %
            items.length;
    items[next]?.focus();
    items[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  const blockLabel =
    state?.block === 2
      ? labels.heading2
      : state?.block === 3
        ? labels.heading3
        : state?.block === 4
          ? labels.heading4
          : labels.paragraph;

  const fontSizes: Array<[JournalFontSize | null, string, string]> = [
    ["sm", labels.fontSizeSmall, "text-xs"],
    [null, labels.fontSizeNormal, "text-sm"],
    ["lg", labels.fontSizeLarge, "text-base"],
    ["xl", labels.fontSizeXLarge, "text-lg"],
  ];

  return (
    <div
      className={cn(
        "min-w-0 max-w-full rounded-xl border bg-card text-card-foreground shadow-xs transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30",
        readOnly && "bg-muted/30",
        className,
      )}
      aria-busy={uploading > 0 || undefined}
    >
      <div
        role="toolbar"
        aria-label={labels.toolbar}
        aria-disabled={disabled || undefined}
        onKeyDown={onToolbarKeyDown}
        className={cn(
          "sticky top-0 z-10 flex items-center gap-0.5 overflow-x-auto [contain:inline-size] rounded-t-xl border-b bg-card/95 p-1 backdrop-blur [scrollbar-width:thin] print:hidden",
          toolbarClassName,
        )}
      >
        <ToolbarMenu
          label={labels.blockType}
          disabled={disabled}
          wide
          trigger={
            <>
              <span className="max-w-28 truncate text-sm font-medium">
                {blockLabel}
              </span>
              <ChevronDown aria-hidden className="size-4! opacity-60" />
            </>
          }
        >
          {(
            [
              ["paragraph", labels.paragraph, "text-sm"],
              [2, labels.heading2, "text-lg font-semibold"],
              [3, labels.heading3, "text-base font-semibold"],
              [4, labels.heading4, "text-sm font-semibold"],
            ] as const
          ).map(([level, label, style]) => (
            <DropdownMenuItem
              key={level}
              className="min-h-11 md:min-h-9"
              onClick={() =>
                level === "paragraph"
                  ? chain().setParagraph().run()
                  : chain().setHeading({ level }).run()
              }
            >
              <span className={cn("flex-1", style)}>{label}</span>
              {state?.block === level ? <Check aria-hidden /> : null}
            </DropdownMenuItem>
          ))}
        </ToolbarMenu>
        <Separator />
        <ToolbarButton
          label={labels.bold}
          pressed={state?.bold ?? false}
          disabled={disabled}
          onClick={() => chain().toggleBold().run()}
        >
          <Bold aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.italic}
          pressed={state?.italic ?? false}
          disabled={disabled}
          onClick={() => chain().toggleItalic().run()}
        >
          <Italic aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.underline}
          pressed={state?.underline ?? false}
          disabled={disabled}
          onClick={() => chain().toggleUnderline().run()}
        >
          <Underline aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.strike}
          pressed={state?.strike ?? false}
          disabled={disabled}
          onClick={() => chain().toggleStrike().run()}
        >
          <Strikethrough aria-hidden />
        </ToolbarButton>
        <ToolbarMenu
          label={labels.textColor}
          disabled={disabled}
          grid
          trigger={
            <span className="relative flex flex-col items-center">
              <Baseline aria-hidden />
              <span
                aria-hidden
                className={cn(
                  "absolute -bottom-1 h-1 w-4 rounded-full",
                  state?.color
                    ? RICH_TEXT_SWATCH_CLASS[state.color]
                    : "bg-foreground/70",
                )}
              />
            </span>
          }
        >
          <DropdownMenuItem
            className="col-span-5 min-h-11 md:min-h-9"
            onClick={() => setColor(null)}
          >
            <span
              aria-hidden
              className="size-4 rounded-full border bg-foreground"
            />
            <span className="flex-1">{labels.colorDefault}</span>
            {state && !state.color ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
          {journalColors.map((color) => (
            <DropdownMenuItem
              key={color}
              aria-label={labels.colors[color]}
              title={labels.colors[color]}
              className="size-11 justify-center p-0 md:size-9"
              onClick={() => setColor(color)}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-6 items-center justify-center rounded-full text-white",
                  RICH_TEXT_SWATCH_CLASS[color],
                )}
              >
                {state?.color === color ? (
                  <Check className="size-3.5!" />
                ) : null}
              </span>
            </DropdownMenuItem>
          ))}
        </ToolbarMenu>
        <ToolbarMenu
          label={labels.highlight}
          disabled={disabled}
          grid
          trigger={
            <span className="relative flex flex-col items-center">
              <Highlighter aria-hidden />
              <span
                aria-hidden
                className={cn(
                  "absolute -bottom-1 h-1 w-4 rounded-full",
                  state?.highlight
                    ? RICH_TEXT_SWATCH_CLASS[state.highlight]
                    : "bg-transparent",
                )}
              />
            </span>
          }
        >
          <DropdownMenuItem
            className="col-span-5 min-h-11 md:min-h-9"
            onClick={() => setHighlight(null)}
          >
            <span aria-hidden className="size-4 rounded-sm border" />
            <span className="flex-1">{labels.highlightNone}</span>
            {state && !state.highlight ? <Check aria-hidden /> : null}
          </DropdownMenuItem>
          {journalColors.map((color) => (
            <DropdownMenuItem
              key={color}
              aria-label={labels.colors[color]}
              title={labels.colors[color]}
              className="size-11 justify-center p-0 md:size-9"
              onClick={() => setHighlight(color)}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-6 items-center justify-center rounded-md border border-foreground/10 text-xs font-semibold text-foreground",
                  RICH_TEXT_HIGHLIGHT_CLASS[color],
                )}
              >
                {state?.highlight === color ? (
                  <Check className="size-3.5!" />
                ) : (
                  "A"
                )}
              </span>
            </DropdownMenuItem>
          ))}
        </ToolbarMenu>
        <ToolbarMenu
          label={labels.fontSize}
          disabled={disabled}
          trigger={<Type aria-hidden />}
        >
          {fontSizes.map(([size, label, style]) => (
            <DropdownMenuItem
              key={size ?? "normal"}
              className="min-h-11 md:min-h-9"
              onClick={() => setFontSize(size)}
            >
              <span className={cn("flex-1", style)}>{label}</span>
              {state && state.fontSize === size ? <Check aria-hidden /> : null}
            </DropdownMenuItem>
          ))}
        </ToolbarMenu>
        <Separator />
        <ToolbarButton
          label={labels.bulletList}
          pressed={state?.bulletList ?? false}
          disabled={disabled}
          onClick={() => chain().toggleBulletList().run()}
        >
          <List aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.orderedList}
          pressed={state?.orderedList ?? false}
          disabled={disabled}
          onClick={() => chain().toggleOrderedList().run()}
        >
          <ListOrdered aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.blockquote}
          pressed={state?.blockquote ?? false}
          disabled={disabled}
          onClick={() => chain().toggleBlockquote().run()}
        >
          <Quote aria-hidden />
        </ToolbarButton>
        <ToolbarMenu
          label={labels.table}
          disabled={disabled}
          trigger={<Table2 aria-hidden />}
        >
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            disabled={state?.inTable}
            onClick={() =>
              chain()
                .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                .run()
            }
          >
            {labels.tableInsert}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            disabled={!state?.inTable}
            onClick={() => chain().addRowAfter().run()}
          >
            {labels.tableAddRow}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            disabled={!state?.inTable}
            onClick={() => chain().addColumnAfter().run()}
          >
            {labels.tableAddColumn}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            disabled={!state?.inTable}
            onClick={() => chain().deleteRow().run()}
          >
            {labels.tableDeleteRow}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            disabled={!state?.inTable}
            onClick={() => chain().deleteColumn().run()}
          >
            {labels.tableDeleteColumn}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="min-h-11 md:min-h-9"
            variant="destructive"
            disabled={!state?.inTable}
            onClick={() => chain().deleteTable().run()}
          >
            {labels.tableDelete}
          </DropdownMenuItem>
        </ToolbarMenu>
        <ToolbarButton
          label={labels.horizontalRule}
          disabled={disabled}
          onClick={() => chain().setHorizontalRule().run()}
        >
          <Minus aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.link}
          pressed={state?.link ?? false}
          disabled={disabled}
          onClick={openLink}
        >
          <Link2 aria-hidden />
        </ToolbarButton>
        {onImageUpload ? (
          <ToolbarButton
            label={labels.image}
            disabled={disabled}
            onClick={() => fileInput.current?.click()}
          >
            <ImagePlus aria-hidden />
          </ToolbarButton>
        ) : null}
        <Separator />
        <ToolbarButton
          label={labels.undo}
          disabled={disabled || !state?.canUndo}
          onClick={() => chain().undo().run()}
        >
          <Undo2 aria-hidden />
        </ToolbarButton>
        <ToolbarButton
          label={labels.redo}
          disabled={disabled || !state?.canRedo}
          onClick={() => chain().redo().run()}
        >
          <Redo2 aria-hidden />
        </ToolbarButton>
        {uploading > 0 ? (
          <span
            role="status"
            className="ml-auto flex shrink-0 items-center gap-1.5 px-2 text-xs whitespace-nowrap text-muted-foreground"
          >
            <Loader2
              aria-hidden
              className="size-4 animate-spin motion-reduce:animate-none"
            />
            {labels.imageUploading}
          </span>
        ) : null}
      </div>

      <EditorContent editor={editor} />

      {onImageUpload ? (
        <input
          ref={fileInput}
          type="file"
          accept={IMAGE_ACCEPT}
          multiple
          hidden
          tabIndex={-1}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void uploadImages(files);
          }}
        />
      ) : null}

      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent
          closeLabel={labels.close}
          className="gap-5 p-5 sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>{labels.linkTitle}</DialogTitle>
            <DialogDescription>{labels.linkDescription}</DialogDescription>
          </DialogHeader>
          <form onSubmit={applyLink} className="grid gap-5">
            <div className="grid gap-2">
              <label htmlFor={linkInputId} className="text-sm font-medium">
                {labels.linkUrl}
              </label>
              <Input
                id={linkInputId}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={linkValue}
                aria-invalid={linkError || undefined}
                aria-describedby={linkError ? linkErrorId : undefined}
                onChange={(event) => {
                  setLinkValue(event.target.value);
                  setLinkError(false);
                }}
                className="min-h-11"
                autoFocus
              />
              {linkError ? (
                <p
                  id={linkErrorId}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {labels.linkInvalid}
                </p>
              ) : null}
            </div>
            <DialogFooter className="-mx-5 -mb-5 px-5">
              {state?.link ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 sm:mr-auto"
                  onClick={removeLink}
                >
                  {labels.linkRemove}
                </Button>
              ) : null}
              <DialogClose
                render={
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                  />
                }
              >
                {labels.cancel}
              </DialogClose>
              <Button type="submit" className="min-h-11">
                {labels.linkApply}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
