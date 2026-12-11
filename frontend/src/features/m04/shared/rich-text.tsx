"use client";

import dynamic from "next/dynamic";
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import type {
  RichTextEditorLabels,
  RichTextEditorProps,
} from "@qllh/ui/components/rich-text/rich-text-editor";
import { Skeleton } from "@qllh/ui/components/skeleton";

/** Nhãn thanh công cụ trình soạn (đã dịch) cho `RichTextEditor`. */
export function useRichTextEditorLabels(): RichTextEditorLabels {
  const t = useTranslations();
  return useMemo(
    () => ({
      editor: t("m04EditorLabel"),
      toolbar: t("m04EditorToolbar"),
      blockType: t("m04EditorBlockType"),
      paragraph: t("m04EditorParagraph"),
      heading2: t("m04EditorHeading2"),
      heading3: t("m04EditorHeading3"),
      heading4: t("m04EditorHeading4"),
      bold: t("m04EditorBold"),
      italic: t("m04EditorItalic"),
      underline: t("m04EditorUnderline"),
      strike: t("m04EditorStrike"),
      textColor: t("m04EditorTextColor"),
      highlight: t("m04EditorHighlight"),
      colorDefault: t("m04EditorColorDefault"),
      highlightNone: t("m04EditorHighlightNone"),
      colors: {
        gray: t("m04ColorGray"),
        red: t("m04ColorRed"),
        orange: t("m04ColorOrange"),
        yellow: t("m04ColorYellow"),
        green: t("m04ColorGreen"),
        teal: t("m04ColorTeal"),
        blue: t("m04ColorBlue"),
        purple: t("m04ColorPurple"),
        pink: t("m04ColorPink"),
      },
      fontSize: t("m04EditorFontSize"),
      fontSizeSmall: t("m04EditorFontSizeSmall"),
      fontSizeNormal: t("m04EditorFontSizeNormal"),
      fontSizeLarge: t("m04EditorFontSizeLarge"),
      fontSizeXLarge: t("m04EditorFontSizeXLarge"),
      bulletList: t("m04EditorBulletList"),
      orderedList: t("m04EditorOrderedList"),
      table: t("m04EditorTable"),
      tableInsert: t("m04EditorTableInsert"),
      tableAddRow: t("m04EditorTableAddRow"),
      tableAddColumn: t("m04EditorTableAddColumn"),
      tableDeleteRow: t("m04EditorTableDeleteRow"),
      tableDeleteColumn: t("m04EditorTableDeleteColumn"),
      tableDelete: t("m04EditorTableDelete"),
      blockquote: t("m04EditorBlockquote"),
      horizontalRule: t("m04EditorHorizontalRule"),
      link: t("m04EditorLink"),
      linkTitle: t("m04EditorLinkTitle"),
      linkDescription: t("m04EditorLinkDescription"),
      linkUrl: t("m04EditorLinkUrl"),
      linkInvalid: t("m04EditorLinkInvalid"),
      linkApply: t("m04EditorLinkApply"),
      linkRemove: t("m04EditorLinkRemove"),
      cancel: t("actionCancel"),
      close: t("modalClose"),
      image: t("m04EditorImage"),
      imageUploading: t("m04EditorImageUploading"),
      imageUploadFailed: t("m04EditorImageUploadFailed"),
      imageRetry: t("m04EditorImageRetry"),
      imageRemove: t("m04EditorImageRemove"),
      imageUnavailable: t("m04EditorImageUnavailable"),
      undo: t("m04EditorUndo"),
      redo: t("m04EditorRedo"),
    }),
    [t],
  );
}

function EditorSkeleton() {
  return (
    <div className="overflow-hidden rounded-xl border bg-card" aria-busy>
      <div className="flex gap-1 border-b p-1.5">
        {Array.from({ length: 8 }, (_, index) => (
          <Skeleton key={index} className="size-9 rounded-md" />
        ))}
      </div>
      <div className="grid gap-2 p-4">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-5/6" />
      </div>
    </div>
  );
}

const LazyEditor = dynamic(
  () =>
    import("@qllh/ui/components/rich-text/rich-text-editor").then(
      (module) => module.RichTextEditor,
    ),
  { ssr: false, loading: EditorSkeleton },
);

/**
 * `RichTextEditor` nạp phía client (không SSR, Tiptap chỉ tải khi cần) với
 * nhãn đã dịch sẵn; `labels`/`placeholder` truyền vào sẽ ghi đè.
 */
export function M04RichTextEditor(
  props: Omit<RichTextEditorProps, "labels"> & {
    labels?: RichTextEditorLabels;
  },
) {
  const t = useTranslations();
  const labels = useRichTextEditorLabels();
  return (
    <LazyEditor
      {...props}
      labels={props.labels ?? labels}
      placeholder={props.placeholder ?? t("m04EditorPlaceholder")}
    />
  );
}
