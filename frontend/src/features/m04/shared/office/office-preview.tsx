"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Info } from "lucide-react";
import type { FormatGroup } from "@qllh/domain";
import { Skeleton } from "@qllh/ui/components/skeleton";
import { cn } from "@qllh/ui/lib/utils";
import {
  classifyPreviewError,
  fetchPreview,
  readPreviewBody,
  type PreviewFailure,
} from "../preview-failure";
import { columnName, parseCsv, type Table } from "./csv";
import { parseDocx, type DocBlock, type DocRun } from "./docx";
import { parsePptx, type Presentation, type SlideItem } from "./pptx";
import { parseXlsx, type SheetData, type Workbook } from "./xlsx";

/** Tệp lớn hơn mức này không đọc trên trình duyệt (tránh treo máy yếu). */
const MAX_FETCH_BYTES = 60 * 1024 * 1024;

export type OfficeGroup = Extract<
  FormatGroup,
  "WORD" | "EXCEL" | "POWERPOINT" | "CSV"
>;

type Parsed =
  | { kind: "csv"; table: Table }
  | { kind: "xlsx"; workbook: Workbook }
  | { kind: "docx"; blocks: DocBlock[]; truncated: boolean }
  | { kind: "pptx"; presentation: Presentation }
  | { kind: "tooLarge" };

class TooLarge extends Error {}

async function load(
  src: string,
  group: OfficeGroup,
  locale: string,
  urls: string[],
  signal: AbortSignal,
): Promise<Parsed> {
  const response = await fetchPreview(src, signal);
  const length = Number(response.headers.get("Content-Length") ?? 0);
  if (length > MAX_FETCH_BYTES) {
    await response.body?.cancel().catch(() => undefined);
    throw new TooLarge();
  }
  const buffer = await readPreviewBody(() => response.arrayBuffer());
  if (buffer.byteLength > MAX_FETCH_BYTES) throw new TooLarge();
  if (group === "CSV")
    return {
      kind: "csv",
      table: parseCsv(new TextDecoder("utf-8").decode(buffer)),
    };
  if (group === "EXCEL")
    return { kind: "xlsx", workbook: await parseXlsx(buffer, locale) };
  if (group === "WORD")
    return { kind: "docx", ...(await parseDocx(buffer, urls)) };
  return { kind: "pptx", presentation: await parsePptx(buffer, urls) };
}

/**
 * Xem trước Word/Excel/PowerPoint/CSV: tải byte qua route có kiểm quyền rồi
 * tự đọc và vẽ lại bằng phần tử React (không `innerHTML`, không chạy macro).
 */
export function OfficePreview({
  src,
  group,
  onError,
}: {
  src: string;
  group: OfficeGroup;
  onError: (failure: PreviewFailure) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [state, setState] = useState<{ src: string; parsed: Parsed } | null>(
    null,
  );
  // Hàm báo lỗi của cha đổi mỗi lần render: giữ qua ref để không tải lại tệp.
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });

  useEffect(() => {
    const controller = new AbortController();
    const urls: string[] = [];
    load(src, group, locale, urls, controller.signal)
      .then((parsed) => setState({ src, parsed }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof TooLarge)
          setState({ src, parsed: { kind: "tooLarge" } });
        else errorRef.current(classifyPreviewError(error));
      });
    return () => {
      controller.abort();
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, [src, group, locale]);

  if (!state || state.src !== src)
    return (
      <div className="grid gap-3 p-6" aria-busy>
        <span className="sr-only">{t("m04PreviewLoading")}</span>
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-11/12" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-40 w-full" />
      </div>
    );

  const { parsed } = state;
  if (parsed.kind === "tooLarge")
    return (
      <p className="flex h-full items-center justify-center p-6 text-center text-sm text-muted-foreground">
        {t("m04PreviewTooLarge")}
      </p>
    );
  if (parsed.kind === "csv") return <TableView table={parsed.table} />;
  if (parsed.kind === "xlsx")
    return (
      <WorkbookView
        workbook={parsed.workbook}
        onError={() => errorRef.current("unreadable")}
      />
    );
  if (parsed.kind === "docx")
    return <DocumentView blocks={parsed.blocks} truncated={parsed.truncated} />;
  return <SlidesView presentation={parsed.presentation} />;
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 border-b bg-muted/50 px-4 py-2 text-xs text-muted-foreground">
      <Info aria-hidden className="mt-px size-3.5 shrink-0" />
      {children}
    </p>
  );
}

function Empty() {
  const t = useTranslations();
  return (
    <p className="p-6 text-center text-sm text-muted-foreground">
      {t("m04PreviewEmptyFile")}
    </p>
  );
}

/* ───────────── Bảng (CSV / Excel) ───────────── */

type GridCell = {
  text: string;
  bold?: boolean;
  numeric?: boolean;
  colSpan?: number;
  rowSpan?: number;
  hidden?: boolean;
};

function Grid({
  rows,
  columns,
  widths,
}: {
  rows: GridCell[][];
  columns: number;
  widths?: Array<number | null>;
}) {
  if (!rows.length) return <Empty />;
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="sticky top-0 left-0 z-20 border-r border-b bg-muted px-2" />
            {Array.from({ length: columns }, (_, index) => (
              <th
                key={index}
                scope="col"
                style={
                  widths?.[index] ? { minWidth: widths[index]! } : undefined
                }
                className="sticky top-0 z-10 min-w-20 border-r border-b bg-muted px-2 py-1 text-xs font-medium text-muted-foreground"
              >
                {columnName(index)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              <th
                scope="row"
                className="sticky left-0 z-10 border-r border-b bg-muted px-2 text-right text-xs font-medium text-muted-foreground tabular-nums"
              >
                {rowIndex + 1}
              </th>
              {row.map((cell, columnIndex) =>
                cell.hidden ? null : (
                  <td
                    key={columnIndex}
                    colSpan={cell.colSpan}
                    rowSpan={cell.rowSpan}
                    className={cn(
                      "max-w-96 border-r border-b bg-background px-2 py-1 align-top whitespace-pre-wrap",
                      cell.numeric && "text-right tabular-nums",
                      cell.bold && "font-semibold",
                    )}
                  >
                    {cell.text}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableView({ table }: { table: Table }) {
  const t = useTranslations();
  return (
    <div className="flex h-full flex-col">
      {table.truncated ? (
        <Note>
          {t("m04PreviewRowsTruncated", {
            shown: table.rows.length,
            total: table.totalRows,
          })}
        </Note>
      ) : null}
      <Grid
        rows={table.rows.map((row) => row.map((text) => ({ text })))}
        columns={table.columns}
      />
    </div>
  );
}

function WorkbookView({
  workbook,
  onError,
}: {
  workbook: Workbook;
  onError: () => void;
}) {
  const t = useTranslations();
  const [active, setActive] = useState(0);
  const [sheets, setSheets] = useState<Record<number, SheetData>>({});
  const sheet = sheets[active];
  const errorRef = useRef(onError);
  useEffect(() => {
    errorRef.current = onError;
  });

  useEffect(() => {
    if (sheets[active]) return;
    let alive = true;
    workbook.sheets[active]!.load()
      .then(
        (data) => alive && setSheets((value) => ({ ...value, [active]: data })),
      )
      .catch(() => alive && errorRef.current());
    return () => {
      alive = false;
    };
  }, [active, sheets, workbook]);

  return (
    <div className="flex h-full flex-col">
      <Note>{t("m04PreviewOfficeNote")}</Note>
      {sheet?.truncated ? (
        <Note>
          {t("m04PreviewRowsTruncated", {
            shown: sheet.rows.length,
            total: sheet.totalRows,
          })}
        </Note>
      ) : null}
      {sheet ? (
        <Grid rows={sheet.rows} columns={sheet.columns} widths={sheet.widths} />
      ) : (
        <div className="grid flex-1 gap-2 p-4" aria-busy>
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      )}
      {workbook.sheets.length > 1 ? (
        <div
          role="tablist"
          aria-label={t("m04PreviewSheets")}
          className="flex shrink-0 gap-1 overflow-x-auto border-t bg-muted/60 p-1.5"
        >
          {workbook.sheets.map((item, index) => (
            <button
              key={index}
              type="button"
              role="tab"
              aria-selected={index === active}
              onClick={() => setActive(index)}
              className={cn(
                "min-h-9 shrink-0 rounded-md px-3 text-sm whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                index === active
                  ? "bg-background font-medium text-primary shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ───────────── Word ───────────── */

const HEADING_CLASS: Record<number, string> = {
  1: "text-2xl font-bold mt-6",
  2: "text-xl font-bold mt-5",
  3: "text-lg font-semibold mt-4",
  4: "text-base font-semibold mt-3",
  5: "text-base font-semibold mt-3",
  6: "text-sm font-semibold mt-3",
  7: "text-3xl font-bold mt-2",
};

function Runs({ runs }: { runs: DocRun[] }) {
  return runs.map((run, index) => {
    if (run.kind === "break") return <br key={index} />;
    if (run.kind === "image")
      return (
        // Ảnh `blob:` tạo từ gói DOCX đang xem.
        <img
          key={index}
          src={run.src}
          alt=""
          width={run.width || undefined}
          height={run.height || undefined}
          className="inline-block h-auto max-w-full align-middle"
        />
      );
    const className = cn(
      run.bold && "font-bold",
      run.italic && "italic",
      run.underline && "underline",
      run.strike && "line-through",
    );
    const text = <span className={className || undefined}>{run.text}</span>;
    return run.href ? (
      <a
        key={index}
        href={run.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="text-blue-700 underline"
      >
        {text}
      </a>
    ) : (
      <Fragment key={index}>{text}</Fragment>
    );
  });
}

function Blocks({ blocks }: { blocks: DocBlock[] }) {
  return blocks.map((block, index) => {
    if (block.kind === "table")
      return (
        <div key={index} className="my-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) =>
                    cell.hidden ? null : (
                      <td
                        key={cellIndex}
                        colSpan={cell.colSpan}
                        rowSpan={cell.rowSpan}
                        className="border border-neutral-300 px-2 py-1 align-top"
                      >
                        <Blocks blocks={cell.blocks} />
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    const empty = !block.runs.length;
    const Tag = block.heading
      ? block.heading === 7
        ? "h1"
        : (`h${Math.min(block.heading + 1, 6)}` as "h2")
      : "p";
    return (
      <Tag
        key={index}
        style={{
          paddingLeft:
            block.marker !== undefined
              ? `${(block.level + 1) * 1.5}rem`
              : undefined,
        }}
        className={cn(
          "relative leading-relaxed whitespace-pre-wrap break-words",
          block.heading ? HEADING_CLASS[block.heading] : "my-1.5",
          block.align === "center" && "text-center",
          block.align === "right" && "text-right",
          block.align === "justify" && "text-justify",
          empty && "min-h-4",
        )}
      >
        {block.marker ? (
          <span
            aria-hidden
            className="absolute w-5 text-right"
            style={{ left: `${block.level * 1.5}rem` }}
          >
            {block.marker}
          </span>
        ) : null}
        <Runs runs={block.runs} />
      </Tag>
    );
  });
}

function DocumentView({
  blocks,
  truncated,
}: {
  blocks: DocBlock[];
  truncated: boolean;
}) {
  const t = useTranslations();
  return (
    <div className="flex h-full flex-col">
      <Note>{t("m04PreviewOfficeNote")}</Note>
      {truncated ? <Note>{t("m04PreviewDocTruncated")}</Note> : null}
      <div className="min-h-0 flex-1 overflow-auto bg-muted/60 p-2 sm:p-6">
        {/* Giấy luôn trắng như bản in, ở cả giao diện tối. */}
        <article className="mx-auto max-w-[52rem] rounded-sm bg-white px-5 py-6 text-[15px] text-neutral-900 shadow-md sm:px-14 sm:py-12">
          {blocks.length ? <Blocks blocks={blocks} /> : <Empty />}
        </article>
      </div>
    </div>
  );
}

/* ───────────── PowerPoint ───────────── */

const position = (box: { x: number; y: number; w: number; h: number }) => ({
  left: `${box.x}%`,
  top: `${box.y}%`,
  width: `${box.w}%`,
  height: `${box.h}%`,
});

function SlideItemView({ item }: { item: SlideItem }) {
  if (item.kind === "image")
    return (
      // Ảnh `blob:` tạo từ gói PPTX đang xem.
      <img
        src={item.src}
        alt=""
        className="absolute object-contain"
        style={position(item.box)}
      />
    );
  if (item.kind === "table")
    return (
      <div className="absolute overflow-hidden" style={position(item.box)}>
        <table
          className="size-full border-collapse"
          style={{ fontSize: "1.4cqw" }}
        >
          <tbody>
            {item.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="border border-neutral-400 px-[0.6cqw] py-[0.3cqw]"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div
      className={cn(
        "absolute flex flex-col overflow-hidden px-[0.8cqw] py-[0.4cqw]",
        item.anchor === "middle" && "justify-center",
        item.anchor === "bottom" && "justify-end",
      )}
      style={{ ...position(item.box), backgroundColor: item.fill }}
    >
      {item.paragraphs.map((paragraph, index) => (
        <p
          key={index}
          className={cn(
            "leading-tight break-words whitespace-pre-wrap",
            paragraph.align === "center" && "text-center",
            paragraph.align === "right" && "text-right",
            paragraph.align === "justify" && "text-justify",
          )}
          style={{
            paddingLeft: paragraph.bullet
              ? `${1.6 + paragraph.level * 2}cqw`
              : undefined,
            textIndent: paragraph.bullet ? "-1.6cqw" : undefined,
            fontSize: `${paragraph.runs[0]?.size ?? 1.6}cqw`,
            minHeight: "1em",
          }}
        >
          {paragraph.bullet ? (
            <span aria-hidden className="inline-block w-[1.6cqw] indent-0">
              {paragraph.bullet}
            </span>
          ) : null}
          {paragraph.runs.map((run, runIndex) => (
            <span
              key={runIndex}
              className={cn(
                run.bold && "font-bold",
                run.italic && "italic",
                run.underline && "underline",
              )}
              style={{ fontSize: `${run.size}cqw`, color: run.color }}
            >
              {run.text}
            </span>
          ))}
        </p>
      ))}
    </div>
  );
}

function SlidesView({ presentation }: { presentation: Presentation }) {
  const t = useTranslations();
  const total = presentation.slides.length;
  return (
    <div className="flex h-full flex-col">
      <Note>{t("m04PreviewOfficeNote")}</Note>
      {presentation.truncated ? (
        <Note>{t("m04PreviewDocTruncated")}</Note>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto bg-muted/60 p-2 sm:p-6">
        {total ? (
          <ol className="mx-auto grid max-w-4xl gap-6">
            {presentation.slides.map((slide, index) => (
              <li key={index} className="grid gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("m04PreviewSlide", { index: index + 1, total })}
                </span>
                <div
                  className="@container relative w-full overflow-hidden rounded-md bg-white text-neutral-900 shadow-md"
                  style={{
                    aspectRatio: presentation.ratio,
                    backgroundColor: slide.background,
                  }}
                >
                  {slide.items.map((item, itemIndex) => (
                    <SlideItemView key={itemIndex} item={item} />
                  ))}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <Empty />
        )}
      </div>
    </div>
  );
}
