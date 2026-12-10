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
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      strike?: boolean;
      href?: string;
    }
  | { kind: "break" }
  | { kind: "image"; src: string; width: number; height: number };

export type DocBlock =
  | {
      kind: "paragraph";
      /** 0 = đoạn thường, 1–6 = tiêu đề, 7 = tiêu đề tài liệu (Title). */
      heading: number;
      align: "left" | "center" | "right" | "justify";
      /** Dấu đầu dòng đã tính sẵn ("•", "1.", "a.") và cấp thụt lề. */
      marker?: string;
      level: number;
      runs: DocRun[];
    }
  | { kind: "table"; rows: DocCell[][] };

export type DocCell = {
  blocks: DocBlock[];
  colSpan: number;
  rowSpan: number;
  hidden?: boolean;
};

/** Giới hạn khối hiện để tài liệu rất dài không làm treo trình duyệt. */
const MAX_BLOCKS = 5000;
const EMU_PER_PX = 9525;
const BULLETS = ["•", "◦", "▪"];

function roman(value: number) {
  const table: Array<[number, string]> = [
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
  ];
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
  let out = "";
  let rest = value;
  while (rest > 0) {
    const index = (rest - 1) % 26;
    out = String.fromCharCode(97 + index) + out;
    rest = Math.floor((rest - 1) / 26);
  }
  return out;
}

function marker(format: string, count: number, level: number) {
  switch (format) {
    case "bullet":
    case "none":
      return format === "none" ? "" : BULLETS[level % BULLETS.length]!;
    case "lowerLetter":
      return `${letters(count)}.`;
    case "upperLetter":
      return `${letters(count).toUpperCase()}.`;
    case "lowerRoman":
      return `${roman(count)}.`;
    case "upperRoman":
      return `${roman(count).toUpperCase()}.`;
    default:
      return `${count}.`;
  }
}

/**
 * Đọc DOCX thành danh sách khối đơn giản: đoạn (tiêu đề, căn lề, danh sách,
 * đậm/nghiêng/gạch, liên kết, ảnh) và bảng (gộp ô). Không giữ phông/màu/
 * khoảng cách chi tiết; không chạy macro hay trường động.
 */
export async function parseDocx(buffer: ArrayBuffer, urls: string[]) {
  const zip = readZip(buffer);
  const main = "word/document.xml";
  const text = await zip.text(main);
  if (!text) throw new OfficeParseError("DOCX_NO_DOCUMENT");
  const doc = parseXml(text);
  const rels = await readRels(zip, main);
  const loadImage = imageLoader(zip, urls);

  // Kiểu đoạn → cấp tiêu đề.
  const headingOf = new Map<string, number>();
  const stylesText = await zip.text("word/styles.xml");
  if (stylesText)
    for (const style of all(parseXml(stylesText), "style")) {
      const id = attr(style, "styleId");
      const name = (attr(kid(style, "name"), "val") ?? "").toLowerCase();
      if (!id) continue;
      const match = /^heading\s*(\d)$/.exec(name);
      const outline = numberAttr(path(style, "pPr", "outlineLvl"), "val");
      if (name === "title") headingOf.set(id, 7);
      else if (match) headingOf.set(id, Math.min(6, Number(match[1])));
      else if (outline !== null && outline < 6) headingOf.set(id, outline + 1);
    }

  // Định dạng danh sách: numId → abstractNum → cấp → numFmt.
  const formats = new Map<string, Map<number, string>>();
  const numberingText = await zip.text("word/numbering.xml");
  if (numberingText) {
    const numbering = parseXml(numberingText);
    const abstract = new Map<string, Map<number, string>>();
    for (const item of all(numbering, "abstractNum")) {
      const levels = new Map<number, string>();
      for (const lvl of kids(item, "lvl"))
        levels.set(
          numberAttr(lvl, "ilvl") ?? 0,
          attr(kid(lvl, "numFmt"), "val") ?? "decimal",
        );
      abstract.set(attr(item, "abstractNumId") ?? "", levels);
    }
    for (const num of all(numbering, "num")) {
      const levels = abstract.get(attr(kid(num, "abstractNumId"), "val") ?? "");
      if (levels) formats.set(attr(num, "numId") ?? "", levels);
    }
  }
  const counters = new Map<string, number[]>();

  let blockCount = 0;
  let truncated = false;

  async function runsOf(
    element: Element,
    out: DocRun[],
    href: string | undefined,
    links: Map<string, Relationship>,
  ) {
    for (const node of kids(element)) {
      switch (node.localName) {
        case "r": {
          const props = kid(node, "rPr");
          const format = {
            bold: toggle(kid(props, "b")),
            italic: toggle(kid(props, "i")),
            underline:
              Boolean(kid(props, "u")) &&
              attr(kid(props, "u"), "val") !== "none",
            strike:
              toggle(kid(props, "strike")) || toggle(kid(props, "dstrike")),
            href,
          };
          for (const part of kids(node)) {
            if (part.localName === "t")
              out.push({
                kind: "text",
                text: part.textContent ?? "",
                ...format,
              });
            else if (part.localName === "tab")
              out.push({ kind: "text", text: "\t", ...format });
            else if (part.localName === "br" || part.localName === "cr")
              out.push({ kind: "break" });
            else if (
              part.localName === "drawing" ||
              part.localName === "pict"
            ) {
              const blip = all(part, "blip")[0];
              const target = links.get(relAttr(blip, "embed") ?? "");
              const src =
                target && !target.external
                  ? await loadImage(target.target)
                  : null;
              if (!src) continue;
              const extent = all(part, "extent")[0];
              const width = Math.round(
                (numberAttr(extent, "cx") ?? 0) / EMU_PER_PX,
              );
              const height = Math.round(
                (numberAttr(extent, "cy") ?? 0) / EMU_PER_PX,
              );
              out.push({ kind: "image", src, width, height });
            }
          }
          break;
        }
        case "hyperlink": {
          const target = links.get(relAttr(node) ?? "");
          await runsOf(
            node,
            out,
            safeHref(target?.external ? target.target : null) ?? href,
            links,
          );
          break;
        }
        case "ins":
        case "smartTag":
        case "sdt":
        case "sdtContent":
        case "fldSimple":
        case "customXml":
          await runsOf(node, out, href, links);
          break;
        default:
          break;
      }
    }
  }

  async function paragraph(element: Element): Promise<DocBlock> {
    const props = kid(element, "pPr");
    const styleId = attr(kid(props, "pStyle"), "val") ?? "";
    const jc = attr(kid(props, "jc"), "val");
    const numPr = kid(props, "numPr");
    const numId = attr(kid(numPr, "numId"), "val");
    const level = numberAttr(kid(numPr, "ilvl"), "val") ?? 0;
    let bullet: string | undefined;
    if (numId && numId !== "0") {
      const counter = counters.get(numId) ?? [];
      counter[level] = (counter[level] ?? 0) + 1;
      counter.length = level + 1;
      counters.set(numId, counter);
      bullet = marker(
        formats.get(numId)?.get(level) ?? "bullet",
        counter[level]!,
        level,
      );
    }
    const runs: DocRun[] = [];
    await runsOf(element, runs, undefined, rels);
    return {
      kind: "paragraph",
      heading: headingOf.get(styleId) ?? 0,
      align:
        jc === "center"
          ? "center"
          : jc === "right" || jc === "end"
            ? "right"
            : jc === "both" || jc === "distribute"
              ? "justify"
              : "left",
      marker: bullet,
      level: numId && numId !== "0" ? level : 0,
      runs,
    };
  }

  async function table(element: Element): Promise<DocBlock> {
    const rows: DocCell[][] = [];
    // Ô đang gộp dọc theo chỉ số cột lưới.
    const open = new Map<number, DocCell>();
    for (const tr of kids(element, "tr")) {
      const cells: DocCell[] = [];
      let column = 0;
      for (const tc of kids(tr, "tc")) {
        const props = kid(tc, "tcPr");
        const span = numberAttr(kid(props, "gridSpan"), "val") ?? 1;
        const vMerge = kid(props, "vMerge");
        const cell: DocCell = {
          blocks: await blocks(tc),
          colSpan: span,
          rowSpan: 1,
        };
        if (vMerge && attr(vMerge, "val") !== "restart") {
          const head = open.get(column);
          if (head) {
            head.rowSpan += 1;
            cell.hidden = true;
          }
        } else if (vMerge) open.set(column, cell);
        else open.delete(column);
        cells.push(cell);
        column += span;
      }
      rows.push(cells);
    }
    return { kind: "table", rows };
  }

  async function blocks(parent: Element | null): Promise<DocBlock[]> {
    const out: DocBlock[] = [];
    for (const node of kids(parent)) {
      if (blockCount >= MAX_BLOCKS) {
        truncated = true;
        break;
      }
      if (node.localName === "p") {
        blockCount += 1;
        out.push(await paragraph(node));
      } else if (node.localName === "tbl") {
        blockCount += 1;
        out.push(await table(node));
      } else if (node.localName === "sdt")
        out.push(...(await blocks(kid(node, "sdtContent"))));
    }
    return out;
  }

  const body = all(doc, "body")[0] ?? null;
  return { blocks: await blocks(body), truncated };
}
