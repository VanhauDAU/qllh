/** Đọc CSV UTF-8 trong trình duyệt; hỗ trợ dấu ngoặc kép và xuống dòng trong ô. */
export function parseEmailCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '"') {
      if (quoted && input[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error("CSV_UNCLOSED_QUOTE");
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  const first = rows[0]?.map((x) => x.toLowerCase()) ?? [];
  const emailAt = first.findIndex((x) => ["email", "e-mail"].includes(x));
  const nameAt = first.findIndex((x) =>
    ["name", "tên", "ho ten", "họ tên"].includes(x),
  );
  const data = emailAt >= 0 ? rows.slice(1) : rows;
  const seen = new Set<string>();
  return data
    .map((r) => ({
      email: (r[emailAt >= 0 ? emailAt : 0] ?? "").trim().toLowerCase(),
      name: (r[nameAt >= 0 ? nameAt : 1] ?? "").trim(),
    }))
    .filter((r) => r.email && !seen.has(r.email) && (seen.add(r.email), true));
}
