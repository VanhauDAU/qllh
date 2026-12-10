import { MAX_TABLE_COLUMNS, MAX_TABLE_ROWS } from "./csv";
import {
  all,
  attr,
  kid,
  kids,
  numberAttr,
  parseXml,
  readRels,
  relAttr,
} from "./xml";
import { OfficeParseError, readZip } from "./zip";

export type SheetCell = {
  text: string;
  bold?: boolean;
  numeric?: boolean;
  /** Ô gộp: số cột/dòng; ô bị che bởi ô gộp có `hidden`. */
  colSpan?: number;
  rowSpan?: number;
  hidden?: boolean;
};

export type SheetData = {
  rows: SheetCell[][];
  columns: number;
  /** Độ rộng cột (px), theo `<col width>` nếu có. */
  widths: Array<number | null>;
  totalRows: number;
  truncated: boolean;
};

export type Workbook = {
  sheets: Array<{ name: string; load: () => Promise<SheetData> }>;
};

const DATE_FORMAT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47,
]);

/** Mã định dạng có phần ngày/giờ (bỏ chuỗi trong ngoặc kép, `[màu]`…). */
function isDateCode(code: string) {
  const stripped = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
  return /[dmyhs]/i.test(stripped) && !/^[#0.,%\s]+$/.test(stripped);
}

/** Tham chiếu ô `AB12` → [cột, dòng] (đếm từ 0). */
export function cellRef(ref: string) {
  const match = /^([A-Z]+)(\d+)$/.exec(ref.toUpperCase());
  if (!match) return null;
  let column = 0;
  for (const char of match[1]!) column = column * 26 + char.charCodeAt(0) - 64;
  return [column - 1, Number(match[2]) - 1] as const;
}

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 10 }).format(
    Number(value.toPrecision(15)),
  );
}

/** Số ngày kiểu Excel (hệ 1900) → chuỗi ngày/giờ theo ngôn ngữ. */
function formatSerialDate(serial: number, locale: string) {
  const ms = Math.round((serial - 25569) * 86_400_000);
  const date = new Date(ms);
  if (!Number.isFinite(date.getTime())) return String(serial);
  const hasTime = Math.abs(serial % 1) > 1e-9;
  const hasDate = serial >= 1;
  return new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    ...(hasDate
      ? {
          day: "2-digit" as const,
          month: "2-digit" as const,
          year: "numeric" as const,
        }
      : {}),
    ...(hasTime
      ? { hour: "2-digit" as const, minute: "2-digit" as const }
      : {}),
  }).format(date);
}

/**
 * Đọc XLSX: danh sách trang tính hiện, mỗi trang tải khi mở. Hỗ trợ chuỗi
 * dùng chung, số, ngày, phần trăm, đúng/sai, ô gộp, độ rộng cột, chữ đậm.
 * Không tính lại công thức: hiện giá trị đã lưu trong tệp.
 */
export async function parseXlsx(
  buffer: ArrayBuffer,
  locale: string,
): Promise<Workbook> {
  const zip = readZip(buffer);
  const workbookText = await zip.text("xl/workbook.xml");
  if (!workbookText) throw new OfficeParseError("XLSX_NO_WORKBOOK");
  const workbook = parseXml(workbookText);
  const rels = await readRels(zip, "xl/workbook.xml");

  const shared: string[] = [];
  const sharedText = await zip.text("xl/sharedStrings.xml");
  if (sharedText)
    for (const item of all(parseXml(sharedText), "si")) {
      // Bỏ phiên âm (`rPh`), ghép các đoạn `t`.
      let text = "";
      for (const node of all(item, "t"))
        if (node.parentElement?.localName !== "rPh")
          text += node.textContent ?? "";
      shared.push(text);
    }

  const styles: Array<{ date: boolean; percent: boolean; bold: boolean }> = [];
  const stylesText = await zip.text("xl/styles.xml");
  if (stylesText) {
    const doc = parseXml(stylesText);
    const custom = new Map<number, string>();
    for (const format of all(doc, "numFmt"))
      custom.set(
        numberAttr(format, "numFmtId") ?? -1,
        attr(format, "formatCode") ?? "",
      );
    const fonts = kids(all(doc, "fonts")[0], "font").map((font) => {
      const bold = kid(font, "b");
      return Boolean(bold) && attr(bold, "val") !== "0";
    });
    for (const xf of kids(all(doc, "cellXfs")[0], "xf")) {
      const id = numberAttr(xf, "numFmtId") ?? 0;
      const code = custom.get(id) ?? "";
      styles.push({
        date: DATE_FORMAT_IDS.has(id) || (custom.has(id) && isDateCode(code)),
        percent: id === 9 || id === 10 || code.includes("%"),
        bold: fonts[numberAttr(xf, "fontId") ?? 0] ?? false,
      });
    }
  }

  const sheets: Workbook["sheets"] = [];
  for (const sheet of all(workbook, "sheet")) {
    if (
      attr(sheet, "state") === "hidden" ||
      attr(sheet, "state") === "veryHidden"
    )
      continue;
    const rel = rels.get(relAttr(sheet) ?? "");
    if (!rel || rel.external) continue;
    const part = rel.target;
    sheets.push({
      name: attr(sheet, "name") ?? part,
      load: async () => {
        const text = await zip.text(part);
        if (!text) throw new OfficeParseError("XLSX_NO_SHEET");
        return readSheet(parseXml(text), shared, styles, locale);
      },
    });
  }
  if (!sheets.length) throw new OfficeParseError("XLSX_NO_SHEETS");
  return { sheets };
}

function readSheet(
  doc: Document,
  shared: string[],
  styles: Array<{ date: boolean; percent: boolean; bold: boolean }>,
  locale: string,
): SheetData {
  const grid = new Map<number, Map<number, SheetCell>>();
  let maxRow = -1;
  let maxColumn = -1;
  let nextRow = 0;
  for (const row of all(doc, "row")) {
    const rowIndex = (numberAttr(row, "r") ?? nextRow + 1) - 1;
    nextRow = rowIndex + 1;
    let nextColumn = 0;
    for (const cell of kids(row, "c")) {
      const ref = cellRef(attr(cell, "r") ?? "");
      const column = ref ? ref[0] : nextColumn;
      nextColumn = column + 1;
      const type = attr(cell, "t");
      const raw = kid(cell, "v")?.textContent ?? "";
      const style = styles[numberAttr(cell, "s") ?? 0];
      let text = "";
      let numeric = false;
      if (type === "s") text = shared[Number(raw)] ?? "";
      else if (type === "inlineStr")
        text = all(kid(cell, "is"), "t")
          .map((node) => node.textContent ?? "")
          .join("");
      else if (type === "b") text = raw === "1" ? "TRUE" : "FALSE";
      else if (type === "str" || type === "e") text = raw;
      else if (raw !== "") {
        const value = Number(raw);
        if (!Number.isFinite(value)) text = raw;
        else if (style?.date) text = formatSerialDate(value, locale);
        else if (style?.percent) {
          text = `${formatNumber(value * 100, locale)}%`;
          numeric = true;
        } else {
          text = formatNumber(value, locale);
          numeric = true;
        }
      }
      if (text === "" && !style?.bold) continue;
      const line = grid.get(rowIndex) ?? new Map<number, SheetCell>();
      line.set(column, { text, numeric, bold: style?.bold });
      grid.set(rowIndex, line);
      if (text !== "") {
        maxRow = Math.max(maxRow, rowIndex);
        maxColumn = Math.max(maxColumn, column);
      }
    }
  }

  const merges: Array<[number, number, number, number]> = [];
  for (const merge of all(doc, "mergeCell")) {
    const [from, to] = (attr(merge, "ref") ?? "").split(":");
    const start = cellRef(from ?? "");
    const end = cellRef(to ?? "");
    if (!start || !end) continue;
    merges.push([start[0], start[1], end[0], end[1]]);
    maxRow = Math.max(maxRow, start[1]);
    maxColumn = Math.max(maxColumn, start[0]);
  }

  const totalRows = maxRow + 1;
  const rowCount = Math.min(totalRows, MAX_TABLE_ROWS);
  const columns = Math.min(maxColumn + 1, MAX_TABLE_COLUMNS);
  const rows: SheetCell[][] = [];
  for (let row = 0; row < rowCount; row += 1) {
    const line = grid.get(row);
    const cells: SheetCell[] = [];
    for (let column = 0; column < columns; column += 1)
      cells.push(line?.get(column) ?? { text: "" });
    rows.push(cells);
  }
  for (const [c1, r1, c2, r2] of merges) {
    const head = rows[r1]?.[c1];
    if (!head) continue;
    head.colSpan = Math.min(c2, columns - 1) - c1 + 1;
    head.rowSpan = Math.min(r2, rowCount - 1) - r1 + 1;
    for (let row = r1; row <= r2 && row < rowCount; row += 1)
      for (let column = c1; column <= c2 && column < columns; column += 1)
        if (row !== r1 || column !== c1) rows[row]![column]!.hidden = true;
  }

  const widths: Array<number | null> = Array.from(
    { length: columns },
    () => null,
  );
  for (const col of all(doc, "col")) {
    const min = (numberAttr(col, "min") ?? 1) - 1;
    const max = (numberAttr(col, "max") ?? min + 1) - 1;
    const width = numberAttr(col, "width");
    if (width === null) continue;
    for (let index = min; index <= max && index < columns; index += 1)
      widths[index] = Math.round(Math.min(width, 80) * 7 + 10);
  }

  return {
    rows,
    columns,
    widths,
    totalRows,
    truncated: totalRows > rowCount || maxColumn + 1 > columns,
  };
}
