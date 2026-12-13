"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@qllh/ui/components/button";
import { cn } from "@qllh/ui/lib/utils";
import type { DocBlock, DocRun, WordDocument } from "./docx";

function Runs({ runs }: { runs: DocRun[] }) {
  return runs.map((run, index) => {
    if (run.kind === "break" || run.kind === "pageBreak")
      return <br key={index} />;
    const node =
      run.kind === "image" ? (
        // Chỉ ảnh raster đóng gói trong DOCX mới có thể tạo URL blob.
        <img
          src={run.src}
          alt={run.alt}
          width={run.width}
          height={run.height}
          decoding="async"
          className="inline-block h-auto max-w-full align-middle"
        />
      ) : (
        <span
          style={run.style}
          className={cn(run.bold && "font-bold", run.italic && "italic")}
        >
          {run.text}
        </span>
      );
    return run.href ? (
      <a
        key={index}
        href={run.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="text-[#0563c1] underline focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        {node}
      </a>
    ) : (
      <Fragment key={index}>{node}</Fragment>
    );
  });
}

const HEADINGS = ["p", "h2", "h3", "h4", "h5", "h6", "h6", "h1"] as const;

function Blocks({ blocks }: { blocks: DocBlock[] }) {
  return blocks.map((block, index) => {
    if (block.kind === "table")
      return (
        <table
          key={index}
          className="max-w-full border-collapse text-[inherit]"
          style={block.style}
        >
          {block.columns.length ? (
            <colgroup>
              {block.columns.map((width, column) => (
                <col key={column} style={{ width }} />
              ))}
            </colgroup>
          ) : null}
          <tbody>
            {block.rows.map(({ cells, height }, row) => (
              <tr key={row} style={{ height }}>
                {cells.map((cell, column) =>
                  cell.hidden ? null : (
                    <td
                      key={column}
                      colSpan={cell.colSpan}
                      rowSpan={cell.rowSpan}
                      style={cell.style}
                    >
                      <Blocks blocks={cell.blocks} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      );

    const Tag = HEADINGS[block.heading] ?? "p";
    const { style, direction, indent, markerWidth } = block.format;
    return (
      <Tag
        key={index}
        dir={direction}
        className="relative wrap-anywhere whitespace-pre-wrap"
        style={{
          ...block.textStyle,
          ...style,
          backgroundColor:
            style.backgroundColor ?? block.textStyle.backgroundColor,
          marginInlineStart:
            indent ?? (block.marker ? (block.level + 1) * 24 : undefined),
        }}
      >
        {block.marker ? (
          <span
            className="absolute end-full pe-1 whitespace-nowrap"
            style={{ minWidth: Math.max(0, markerWidth ?? 0) }}
          >
            {block.marker}
          </span>
        ) : null}
        {block.runs.length ? <Runs runs={block.runs} /> : <br />}
      </Tag>
    );
  });
}

export function DocxView({ document }: { document: WordDocument }) {
  const t = useTranslations();
  const viewport = useRef<HTMLDivElement>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [actualSize, setActualSize] = useState(false);
  const widestPage = document.pages.reduce(
    (width, page) => Math.max(width, page.layout.width),
    1,
  );

  useEffect(() => {
    const element = viewport.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setAvailableWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const zoom =
    !actualSize && availableWidth
      ? Math.min(1, availableWidth / widestPage)
      : 1;
  const hasContent =
    document.blocks.length > 0 ||
    document.pages.some(({ header, footer }) => header.length || footer.length);
  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-background px-3 py-1">
        <p className="min-w-40 flex-1 text-xs text-muted-foreground">
          {t("m04PreviewWordNote")}
        </p>
        {hasContent ? (
          <div
            className="flex gap-1"
            role="group"
            aria-label={t("m04PreviewWordZoom")}
          >
            <Button
              type="button"
              size="sm"
              variant={actualSize ? "ghost" : "secondary"}
              className="min-h-11 sm:min-h-8"
              aria-pressed={!actualSize}
              onClick={() => setActualSize(false)}
            >
              {t("m04PreviewWordFit")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={actualSize ? "secondary" : "ghost"}
              className="min-h-11 sm:min-h-8"
              aria-pressed={actualSize}
              onClick={() => setActualSize(true)}
            >
              100%
            </Button>
          </div>
        ) : null}
      </div>
      {document.truncated ? (
        <p
          role="status"
          className="border-b bg-muted/50 px-3 py-2 text-xs text-muted-foreground"
        >
          {t("m04PreviewWordTruncated")}
        </p>
      ) : null}
      <div
        ref={viewport}
        tabIndex={hasContent ? 0 : undefined}
        role={hasContent ? "region" : undefined}
        aria-label={hasContent ? t("m04PreviewWordPages") : undefined}
        className="min-h-0 flex-1 overflow-auto bg-muted/60 p-2 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
      >
        {hasContent ? (
          <div className="flex w-max min-w-full flex-col items-center gap-3 sm:gap-5">
            {document.pages.map(({ layout, blocks, header, footer }, index) => {
              const { width, height, margin } = layout;
              return (
                <article
                  key={index}
                  className="flex shrink-0 flex-col bg-white text-[11pt] leading-[1.15] text-black shadow-md [color-scheme:light] [font-family:Calibri,Arial,sans-serif]"
                  style={{
                    zoom,
                    width,
                    minHeight: height,
                    paddingInline: `${margin.left}px ${margin.right}px`,
                    paddingTop: header.length ? margin.header : margin.top,
                    paddingBottom: footer.length
                      ? margin.footer
                      : margin.bottom,
                  }}
                >
                  {header.length ? (
                    <header
                      className="flow-root"
                      style={{
                        minHeight: Math.max(0, margin.top - margin.header),
                      }}
                    >
                      <Blocks blocks={header} />
                    </header>
                  ) : null}
                  <div className="flow-root grow">
                    <Blocks blocks={blocks} />
                  </div>
                  {footer.length ? (
                    <footer
                      className="flex flex-col justify-end"
                      style={{
                        minHeight: Math.max(0, margin.bottom - margin.footer),
                      }}
                    >
                      <div className="flow-root">
                        <Blocks blocks={footer} />
                      </div>
                    </footer>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {t("m04PreviewEmptyFile")}
          </p>
        )}
      </div>
    </div>
  );
}
