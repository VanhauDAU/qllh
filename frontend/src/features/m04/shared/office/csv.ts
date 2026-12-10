/** Số dòng tối đa đưa ra bảng xem trước; phần còn lại tải xuống để xem. */
export const MAX_TABLE_ROWS = 2000;
/** Số cột tối đa hiện trong bảng xem trước. */
export const MAX_TABLE_COLUMNS = 100;

export type Table = {
  rows: string[][];
  /** Tổng số dòng thật (kể cả phần bị cắt). */
  totalRows: number;
  columns: number;
  truncated: boolean;
};

/** Đoán dấu phân cách từ dòng đầu (ngoài ngoặc kép): `,` `;` hoặc tab. */
export function detectDelimiter(text: string) {
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (const char of text.slice(0, 10_000)) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === "\n" || char === "\r")) break;
    else if (!quoted && char in counts) counts[char] += 1;
  }
  const [best, count] = Object.entries(counts).sort(
    (a, b) => b[1] - a[1],
  )[0] ?? [",", 0];
  return count > 0 ? best : ",";
}

/** Phân tích CSV theo RFC 4180 (ngoặc kép, `""`, xuống dòng trong ô). */
export function parseCsv(input: string, maxRows = MAX_TABLE_ROWS): Table {
  const text = input.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let totalRows = 0;
  let columns = 0;
  const pushRow = () => {
    row.push(cell);
    cell = "";
    // Bỏ dòng trống hoàn toàn ở cuối tệp.
    if (row.length === 1 && row[0] === "") {
      row = [];
      return;
    }
    totalRows += 1;
    columns = Math.max(columns, row.length);
    if (rows.length < maxRows) rows.push(row.slice(0, MAX_TABLE_COLUMNS));
    row = [];
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      pushRow();
    } else cell += char;
  }
  if (cell !== "" || row.length) pushRow();
  return {
    rows,
    totalRows,
    columns: Math.min(columns, MAX_TABLE_COLUMNS),
    truncated: totalRows > rows.length || columns > MAX_TABLE_COLUMNS,
  };
}

/** Tên cột kiểu bảng tính: 0 → A, 25 → Z, 26 → AA. */
export function columnName(index: number) {
  let name = "";
  let value = index + 1;
  while (value > 0) {
    const rest = (value - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}
