import type { CSSProperties } from "react";
import {
  integer,
  paragraphFormatting,
  property,
  readWordStyles,
  readWordTheme,
  runFormatting,
  twips,
  wordToggle,
  wordValue,
} from "./docx-format";
import {
  all,
  attr,
  imageLoader,
  kid,
  kids,
  numberAttr,
  parseXml,
  path,
  readRels,
  relAttr,
  safeHref,
  toggle,
  type Relationship,
} from "./xml";
import { OfficeParseError, readZip } from "./zip";

export type DocRun =
  | {
      kind: "text";
      text: string;
      bold: boolean;
      italic: boolean;
      style: CSSProperties;
      href?: string;
    }
  | { kind: "break" }
  | { kind: "pageBreak"; saved: boolean }
  | {
      kind: "image";
      src: string;
      width?: number;
      height?: number;
      alt: string;
      href?: string;
    };

type Paragraph = {
  kind: "paragraph";
  heading: number;
  marker?: string;
  level: number;
  format: ReturnType<typeof paragraphFormatting>;
  textStyle: CSSProperties;
  pageBreakBefore: boolean;
  runs: DocRun[];
};

export type DocBlock =
  | Paragraph
  | {
      kind: "table";
      rows: Array<{ cells: DocCell[]; height?: number }>;
      columns: Array<number | undefined>;
      style: CSSProperties;
    };

type DocCell = {
  blocks: DocBlock[];
  colSpan: number;
  rowSpan: number;
  hidden?: boolean;
  style: CSSProperties;
};

type PageLayout = {
  width: number;
  height: number;
  margin: {
    top: number;
    right: number;
    bottom: number;
    left: number;
    header: number;
    footer: number;
  };
};

export type DocPage = {
  layout: PageLayout;
  blocks: DocBlock[];
  header: DocBlock[];
  footer: DocBlock[];
};

const MAX_BLOCKS = 5000;
const MAX_DEPTH = 32;
const EMU_PER_PX = 9525;
const BULLETS = ["•", "◦", "▪"];

function roman(value: number) {
  if (value < 1 || value > 3999) return String(value);
  const table = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ] as const;
  let out = "";
  let rest = value;
  for (const [amount, text] of table)
    while (rest >= amount) {
      out += text;
      rest -= amount;
    }
  return out;
}

function letters(value: number) {
  if (value < 1) return String(value);
  let out = "";
  for (let rest = value; rest > 0; rest = Math.floor((rest - 1) / 26))
    out = String.fromCharCode(97 + ((rest - 1) % 26)) + out;
  return out;
}

function formattedNumber(format: string, count: number) {
  switch (format) {
    case "lowerLetter":
      return letters(count);
    case "upperLetter":
      return letters(count).toUpperCase();
    case "lowerRoman":
      return roman(count);
    case "upperRoman":
      return roman(count).toUpperCase();
    case "decimalZero":
      return String(count).padStart(2, "0");
    default:
      return String(count);
  }
}

type ListLevel = {
  format: string;
  text?: string;
  start: number;
  props: Element | null;
};

function readNumbering(root: Element | null) {
  const indexes = new Map(
    kids(root, "abstractNum").map((item) => [
      attr(item, "abstractNumId"),
      item,
    ]),
  );
  const lists = new Map<string, ListLevel[]>();
  const levelOf = (item: Element) => integer(attr(item, "ilvl"), 0, 8) ?? 0;
  function readLevel(
    node: Element | null,
    base?: ListLevel,
    start?: string | null,
  ): ListLevel {
    return {
      format: wordValue(node, "numFmt") ?? base?.format ?? "decimal",
      text: wordValue(node, "lvlText")?.slice(0, 128) ?? base?.text,
      start:
        integer(start ?? wordValue(node, "start"), 0, 999999) ??
        base?.start ??
        1,
      props: kid(node, "pPr") ?? base?.props ?? null,
    };
  }
  for (const num of kids(root, "num")) {
    const id = attr(num, "numId");
    if (!id) continue;
    const levels: ListLevel[] = [];
    for (const lvl of kids(indexes.get(wordValue(num, "abstractNumId")), "lvl"))
      levels[levelOf(lvl)] = readLevel(lvl);
    for (const override of kids(num, "lvlOverride")) {
      const index = levelOf(override);
      levels[index] = readLevel(
        kid(override, "lvl"),
        levels[index],
        wordValue(override, "startOverride"),
      );
    }
    lists.set(id, levels);
  }
  return lists;
}

function pageLayout(section: Element | null): PageLayout {
  const size = kid(section, "pgSz");
  const margins = kid(section, "pgMar");
  const landscape = attr(size, "orient") === "landscape";
  const width = twips(attr(size, "w"), 1440) ?? (landscape ? 1056 : 816);
  const height = twips(attr(size, "h"), 1440) ?? (landscape ? 816 : 1056);
  return {
    width,
    height,
    margin: {
      top:
        twips(attr(margins, "top"), 0, height * 7) ?? Math.min(96, height / 4),
      right:
        twips(attr(margins, "right"), 0, width * 7) ?? Math.min(96, width / 4),
      bottom:
        twips(attr(margins, "bottom"), 0, height * 7) ??
        Math.min(96, height / 4),
      left:
        twips(attr(margins, "left"), 0, width * 7) ?? Math.min(96, width / 4),
      header:
        twips(attr(margins, "header"), 0, height * 7) ??
        Math.min(48, height / 8),
      footer:
        twips(attr(margins, "footer"), 0, height * 7) ??
        Math.min(48, height / 8),
    },
  };
}

function widthOf(node: Element | null) {
  const type = attr(node, "type");
  if (type === "pct") {
    const pct = integer(attr(node, "w"), 1, 5000);
    return pct === undefined ? undefined : `${pct / 50}%`;
  }
  return !type || type === "dxa" ? twips(attr(node, "w")) : undefined;
}

function borderOf(node: Element | null) {
  const value = attr(node, "val");
  if (!value) return undefined;
  if (value === "nil" || value === "none") return "none";
  const color = attr(node, "color");
  const line =
    value === "double"
      ? "double"
      : value === "dashed"
        ? "dashed"
        : value === "dotted"
          ? "dotted"
          : "solid";
  const size = integer(attr(node, "sz"), 2, 96) ?? 4;
  return `${size / 8}pt ${line} ${color && /^[\da-f]{6}$/i.test(color) ? `#${color}` : "#000000"}`;
}

/** Đọc dữ liệu Word đã lưu; mọi nội dung hiển thị được dựng lại từ mô hình này. */
export async function parseDocx(buffer: ArrayBuffer, urls: string[]) {
  const zip = readZip(buffer);
  const main = "word/document.xml";
  const text = await zip.text(main);
  if (!text) throw new OfficeParseError("DOCX_NO_DOCUMENT");
  const body = kid(parseXml(text).documentElement, "body");
  if (!body) throw new OfficeParseError("DOCX_NO_BODY");
  const rels = await readRels(zip, main);
  const loadImage = imageLoader(zip, urls);
  const partFor = (type: string) =>
    [...rels.values()].find(
      (rel) => !rel.external && rel.type.endsWith(`/${type}`),
    )?.target;
  async function readPart(part: string) {
    const xml = await zip.text(part);
    return xml ? parseXml(xml).documentElement : null;
  }
  const [themeRoot, styleRoot, numberingRoot, settings] = await Promise.all([
    readPart(partFor("theme") ?? "word/theme/theme1.xml"),
    readPart(partFor("styles") ?? "word/styles.xml"),
    readPart(partFor("numbering") ?? "word/numbering.xml"),
    readPart(partFor("settings") ?? "word/settings.xml"),
  ]);
  const theme = readWordTheme(themeRoot);
  const styles = readWordStyles(styleRoot);
  const numbering = readNumbering(numberingRoot);
  type Context = {
    links: Map<string, Relationship>;
    counters: Map<string, number[]>;
  };
  const content = { links: rels, counters: new Map<string, number[]>() };
  let blockCount = 0;
  let pageBreakCount = 0;
  let truncated = false;

  async function runsOf(
    element: Element,
    out: DocRun[],
    context: Context,
    paragraphStyle: Array<Element | null>,
    href?: string,
    depth = 0,
  ) {
    if (depth > MAX_DEPTH) {
      truncated = true;
      return;
    }
    for (const node of kids(element)) {
      switch (node.localName) {
        case "r": {
          const props = kid(node, "rPr");
          const chain = styles.chain(
            "character",
            wordValue(props, "rStyle") ?? undefined,
          );
          const sources = [
            ...paragraphStyle,
            ...chain.map((item) => kid(item, "rPr")),
            props,
          ];
          if (wordToggle(sources, "vanish")) break;
          for (const part of kids(node)) {
            if (
              part.localName === "t" ||
              part.localName === "tab" ||
              part.localName === "noBreakHyphen" ||
              part.localName === "softHyphen"
            ) {
              const text =
                part.localName === "tab"
                  ? "\t"
                  : part.localName === "noBreakHyphen"
                    ? "‑"
                    : part.localName === "softHyphen"
                      ? "\u00ad"
                      : (part.textContent ?? "");
              const { style, bold, italic } = runFormatting(
                sources,
                theme,
                text,
              );
              out.push({ kind: "text", text, style, bold, italic, href });
            } else if (
              part.localName === "lastRenderedPageBreak" ||
              (part.localName === "br" && attr(part, "type") === "page")
            ) {
              if (pageBreakCount >= MAX_BLOCKS) {
                truncated = true;
              } else {
                pageBreakCount += 1;
                out.push({
                  kind: "pageBreak",
                  saved: part.localName === "lastRenderedPageBreak",
                });
              }
            } else if (part.localName === "br" || part.localName === "cr") {
              out.push({ kind: "break" });
            } else if (
              part.localName === "drawing" ||
              part.localName === "pict"
            ) {
              const drawing = all(part, "blip")[0] ?? all(part, "imagedata")[0];
              const target = context.links.get(
                relAttr(drawing, "embed") ?? relAttr(drawing) ?? "",
              );
              const src =
                target && !target.external
                  ? await loadImage(target.target)
                  : null;
              if (!src) continue;
              const extent = all(part, "extent")[0];
              const dim = (name: string) => {
                const emu = numberAttr(extent, name);
                return emu && emu > 0
                  ? Math.min(4096, Math.round(emu / EMU_PER_PX))
                  : undefined;
              };
              const alt =
                attr(all(part, "docPr")[0], "descr") ??
                attr(drawing, "title") ??
                "";
              out.push({
                kind: "image",
                src,
                width: dim("cx"),
                height: dim("cy"),
                alt,
                href,
              });
            }
          }
          break;
        }
        case "hyperlink": {
          const target = context.links.get(relAttr(node) ?? "");
          await runsOf(
            node,
            out,
            context,
            paragraphStyle,
            safeHref(target?.external ? target.target : null) ?? href,
            depth + 1,
          );
          break;
        }
        case "AlternateContent": {
          const choice = kid(node, "Choice");
          const start = out.length;
          if (choice)
            await runsOf(choice, out, context, paragraphStyle, href, depth + 1);
          const fallback = kid(node, "Fallback");
          if (out.length === start && fallback)
            await runsOf(
              fallback,
              out,
              context,
              paragraphStyle,
              href,
              depth + 1,
            );
          break;
        }
        case "ins":
        case "smartTag":
        case "sdt":
        case "sdtContent":
        case "fldSimple":
        case "customXml":
          await runsOf(node, out, context, paragraphStyle, href, depth + 1);
          break;
      }
    }
  }

  async function paragraph(
    element: Element,
    context: Context,
  ): Promise<Paragraph> {
    const props = kid(element, "pPr");
    const chain = styles.chain(
      "paragraph",
      wordValue(props, "pStyle") ?? undefined,
    );
    const paragraphProps = [
      styles.paragraph,
      ...chain.map((item) => kid(item, "pPr")),
      props,
    ];
    const runProps = [styles.run, ...chain.map((item) => kid(item, "rPr"))];
    let listLevel = 0;
    let numId: string | null = null;
    for (const source of paragraphProps) {
      const num = kid(source, "numPr");
      numId = wordValue(num, "numId") ?? numId;
      listLevel = integer(wordValue(num, "ilvl"), 0, 8) ?? listLevel;
    }
    const levels = numId ? numbering.get(numId) : undefined;
    const definition = levels?.[listLevel];
    let marker: string | undefined;
    if (numId && numId !== "0") {
      const counter = context.counters.get(numId) ?? [];
      counter[listLevel] =
        (counter[listLevel] ?? (definition?.start ?? 1) - 1) + 1;
      counter.length = listLevel + 1;
      context.counters.set(numId, counter);
      const format = definition?.format ?? "bullet";
      if (format === "bullet") {
        const glyph = definition?.text;
        marker =
          glyph && !/[\uE000-\uF8FF]/u.test(glyph)
            ? glyph
            : BULLETS[listLevel % BULLETS.length];
      } else if (format !== "none") {
        marker = (definition?.text ?? `%${listLevel + 1}.`).replace(
          /%([1-9])/g,
          (_, reference: string) => {
            const index = Number(reference) - 1;
            return formattedNumber(
              levels?.[index]?.format ?? "decimal",
              counter[index] ?? levels?.[index]?.start ?? 1,
            );
          },
        );
      }
      paragraphProps.splice(-1, 0, definition?.props ?? null);
    }
    const name = wordValue(chain.at(-1), "name") ?? "";
    const outline = integer(property(paragraphProps, "outlineLvl"), 0, 9);
    const namedHeading = /^heading\s*([1-9])$/i.exec(name);
    const heading = /^title$/i.test(name)
      ? 7
      : outline !== undefined
        ? outline < 9
          ? Math.min(6, outline + 1)
          : 0
        : namedHeading
          ? Math.min(6, Number(namedHeading[1]))
          : 0;
    const runs: DocRun[] = [];
    await runsOf(element, runs, context, runProps);
    const format = paragraphFormatting(paragraphProps, theme, Boolean(marker));
    const { style: textStyle } = runFormatting(runProps, theme, "");
    return {
      kind: "paragraph",
      heading,
      runs,
      marker,
      level: listLevel,
      format,
      textStyle,
      pageBreakBefore: wordToggle(paragraphProps, "pageBreakBefore"),
    };
  }

  async function table(
    element: Element,
    context: Context,
    depth: number,
  ): Promise<DocBlock> {
    const rows: Extract<DocBlock, { kind: "table" }>["rows"] = [];
    const props = kid(element, "tblPr");
    const chain = styles.chain(
      "table",
      wordValue(props, "tblStyle") ?? undefined,
    );
    const tableProps = [
      props,
      ...[...chain].reverse().map((item) => kid(item, "tblPr")),
    ];
    const tableValue = (name: string) =>
      tableProps.find((item) => kid(item, name));
    const tableWidth = widthOf(kid(tableValue("tblW"), "tblW"));
    const look = kid(props, "tblLook");
    const lookMask = parseInt(attr(look, "val") ?? "04A0", 16);
    const lookEnabled = (name: string, flag: number) => {
      const setting = attr(look, name);
      return setting === null
        ? (lookMask & flag) !== 0
        : setting === "1" || setting === "true";
    };
    const rowStyle = (row: number, last: number) => {
      if (row === 0 && lookEnabled("firstRow", 0x20)) return "firstRow";
      if (row === last && lookEnabled("lastRow", 0x40)) return "lastRow";
      if (lookEnabled("noHBand", 0x200)) return null;
      const band = row - Number(lookEnabled("firstRow", 0x20));
      return band % 2 === 0 ? "band1Horz" : "band2Horz";
    };
    const align = wordValue(tableValue("jc"), "jc");
    const columns = kids(kid(element, "tblGrid"), "gridCol")
      .slice(0, 1000)
      .map((item) => twips(attr(item, "w")));
    const trNodes = kids(element, "tr");
    let open = new Map<number, DocCell>();
    for (const [rowIndex, tr] of trNodes.entries()) {
      if (blockCount >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      const rowProps = kid(tr, "trPr");
      const height = twips(attr(kid(rowProps, "trHeight"), "val"));
      const cells: DocCell[] = [];
      const next = new Map<number, DocCell>();
      const tcNodes = kids(tr, "tc");
      const condition = rowStyle(rowIndex, trNodes.length - 1);
      const tableCellProps = [...chain].reverse().flatMap((style) => [
        kid(
          kids(style, "tblStylePr").find(
            (item) => attr(item, "type") === condition,
          ),
          "tcPr",
        ),
        kid(style, "tcPr"),
      ]);
      let column = integer(wordValue(rowProps, "gridBefore"), 0, 1000) ?? 0;
      for (const [cellIndex, tc] of tcNodes.entries()) {
        if (blockCount >= MAX_BLOCKS) {
          truncated = true;
          break;
        }
        const tcProps = kid(tc, "tcPr");
        const span = integer(wordValue(tcProps, "gridSpan"), 1, 1000) ?? 1;
        const merge = kid(tcProps, "vMerge");
        const head = open.get(column);
        const continued = Boolean(
          merge && attr(merge, "val") !== "restart" && head?.colSpan === span,
        );
        const border = (side: string, position: string) => {
          const cellBorder =
            kid(kid(tcProps, "tcBorders"), side) ??
            tableCellProps
              .map((item) => path(item, "tcBorders", side))
              .find(Boolean);
          const tableBorder = tableProps
            .map((item) => path(item, "tblBorders", position))
            .find(Boolean);
          return borderOf(cellBorder ?? tableBorder ?? null);
        };
        const padding = (side: string) =>
          twips(
            attr(
              path(tcProps, "tcMar", side) ??
                path(tableValue("tblCellMar"), "tblCellMar", side),
              "w",
            ),
          );
        const vertical = wordValue(tcProps, "vAlign");
        const cell: DocCell = {
          blocks: continued ? [] : await blocks(tc, context, depth + 1),
          colSpan: span,
          rowSpan: 1,
          hidden: continued,
          style: {
            width: widthOf(kid(tcProps, "tcW")),
            backgroundColor: theme.color(
              kid(tcProps, "shd") ??
                tableCellProps.map((item) => kid(item, "shd")).find(Boolean) ??
                null,
              "fill",
            ),
            verticalAlign:
              vertical === "center"
                ? "middle"
                : vertical === "bottom"
                  ? "bottom"
                  : "top",
            borderTop: border("top", rowIndex ? "insideH" : "top"),
            borderBottom: border(
              "bottom",
              rowIndex + 1 < trNodes.length ? "insideH" : "bottom",
            ),
            borderLeft: border("left", cellIndex ? "insideV" : "left"),
            borderRight: border(
              "right",
              cellIndex + 1 < tcNodes.length ? "insideV" : "right",
            ),
            paddingTop: padding("top"),
            paddingBottom: padding("bottom"),
            paddingLeft: padding("left") ?? padding("start") ?? 7.2,
            paddingRight: padding("right") ?? padding("end") ?? 7.2,
          },
        };
        if (continued && head) {
          head.rowSpan += 1;
          head.style.borderBottom = cell.style.borderBottom;
          next.set(column, head);
        } else if (merge) next.set(column, cell);
        cells.push(cell);
        column += span;
      }
      rows.push({ cells, height });
      open = next;
    }
    return {
      kind: "table",
      rows,
      columns,
      style: {
        width:
          tableWidth ??
          (columns.some((width) => width !== undefined)
            ? columns.reduce<number>((sum, width) => sum + (width ?? 0), 0)
            : undefined),
        tableLayout:
          attr(kid(tableValue("tblLayout"), "tblLayout"), "type") === "fixed"
            ? "fixed"
            : undefined,
        marginInlineStart:
          align === "center" || align === "right"
            ? "auto"
            : twips(attr(kid(tableValue("tblInd"), "tblInd"), "w"), -31680),
        marginInlineEnd: align === "center" ? "auto" : undefined,
      },
    };
  }

  async function blocks(
    parent: Element | null,
    context: Context,
    depth = 0,
    onSection?: (props: Element, offset: number) => void,
  ): Promise<DocBlock[]> {
    const out: DocBlock[] = [];
    if (depth >= MAX_DEPTH) {
      truncated = true;
      return out;
    }
    for (const node of kids(parent)) {
      if (blockCount >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      if (node.localName === "p") {
        blockCount += 1;
        out.push(await paragraph(node, context));
        const section = path(node, "pPr", "sectPr");
        if (section) onSection?.(section, out.length);
      } else if (node.localName === "tbl") {
        blockCount += 1;
        out.push(await table(node, context, depth));
      } else if (node.localName === "sdt") {
        out.push(
          ...(await blocks(
            kid(node, "sdtContent"),
            context,
            depth + 1,
            onSection &&
              ((section, offset) => onSection(section, out.length + offset)),
          )),
        );
      }
    }
    return out;
  }

  const sections: Array<{ props: Element | null; end: number }> = [];
  const bodyBlocks = await blocks(body, content, 0, (props, end) =>
    sections.push({ props, end }),
  );
  if (
    !sections.length ||
    sections.at(-1)!.end < bodyBlocks.length ||
    kid(body, "sectPr")
  )
    sections.push({ props: kid(body, "sectPr"), end: bodyBlocks.length });
  const pages: DocPage[] = [];
  const inheritedParts = new Map<string, DocBlock[]>();
  const partCache = new Map<string, DocBlock[]>();
  const evenAndOdd = toggle(kid(settings, "evenAndOddHeaders"));
  let from = 0;
  for (const section of sections) {
    for (const reference of kids(section.props)) {
      const name = reference.localName;
      if (name !== "headerReference" && name !== "footerReference") continue;
      const rel = rels.get(relAttr(reference) ?? "");
      const kind = name === "headerReference" ? "header" : "footer";
      if (!rel || rel.external || !rel.type.endsWith(`/${kind}`)) continue;
      let part = partCache.get(rel.target);
      if (!part) {
        const root = await readPart(rel.target);
        part = await blocks(root, {
          links: await readRels(zip, rel.target),
          counters: new Map(),
        });
        partCache.set(rel.target, part);
      }
      inheritedParts.set(
        `${kind}:${attr(reference, "type") ?? "default"}`,
        part,
      );
    }
    const layout = pageLayout(section.props);
    const first = toggle(kid(section.props, "titlePg"));
    let active: DocBlock[] = [];
    let firstPage = true;
    let precedingBreak: "saved" | "explicit" | null = null;
    const previous = pages.at(-1);
    const continuous =
      wordValue(section.props, "type") === "continuous" &&
      previous &&
      JSON.stringify(previous.layout) === JSON.stringify(layout);
    const emit = () => {
      if (firstPage && continuous) {
        for (const block of active) previous.blocks.push(block);
        active = [];
        firstPage = false;
        return;
      }
      const type =
        firstPage && first
          ? "first"
          : evenAndOdd && pages.length % 2 === 1
            ? "even"
            : "default";
      pages.push({
        layout,
        blocks: active,
        header: inheritedParts.get(`header:${type}`) ?? [],
        footer: inheritedParts.get(`footer:${type}`) ?? [],
      });
      active = [];
      firstPage = false;
    };
    for (const block of bodyBlocks.slice(from, section.end)) {
      if (block.kind === "table") {
        active.push(block);
        precedingBreak = null;
        continue;
      }
      if (block.pageBreakBefore && (active.length || (continuous && firstPage)))
        emit();
      let runs: DocRun[] = [];
      let marker = block.marker;
      for (const run of block.runs) {
        if (run.kind !== "pageBreak") {
          runs.push(run);
          precedingBreak = null;
          continue;
        }
        if (runs.length) {
          active.push({ ...block, marker, runs });
          marker = undefined;
        }
        if (
          active.length ||
          (continuous && firstPage) ||
          (!run.saved && precedingBreak === "explicit")
        )
          emit();
        if (!run.saved || !precedingBreak)
          precedingBreak = run.saved ? "saved" : "explicit";
        runs = [];
      }
      if (runs.length || !block.runs.length) {
        active.push({ ...block, marker, runs });
        precedingBreak = null;
      }
    }
    if (active.length || firstPage || precedingBreak === "explicit") emit();
    from = section.end;
  }
  return { blocks: bodyBlocks, pages, truncated };
}

export type WordDocument = Awaited<ReturnType<typeof parseDocx>>;
