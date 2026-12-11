import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * Deploy lỗi thì server quay về image trước nhưng KHÔNG hoàn tác migration
 * (docs/06-deployment/README.md, "Migration và quay lại bản trước"). Migration
 * có câu lệnh mà mã cũ có thể không chịu được phải khai báo rõ ở đầu dòng:
 *   -- @rollback safe: <vì sao bản trước vẫn chạy>
 *   -- @rollback unsafe: <vì sao không quay lại được>  (server không tự quay về)
 */
const DIR = "backend/database/prisma/migrations";
/** Các migration tới mốc này đã chạy trên production trước khi có quy tắc. */
const LAST_EXEMPT = "202612210001_m04_lesson_program";
const MARKER = /^-- @rollback (safe|unsafe): \S.{9,}$/m;

const name = String.raw`(?:"?public"?\.)?"?(\w+)"?`;
function riskyStatements(sql: string) {
  const code = sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const created = new Set(
    [
      ...code.matchAll(
        new RegExp(`CREATE TABLE (?:IF NOT EXISTS )?${name}`, "gi"),
      ),
    ].map((match) => match[1]),
  );
  return code
    .split(";")
    .map((statement) => statement.replace(/\s+/g, " ").trim())
    .filter((statement) => {
      if (/\b(DROP (TABLE|TYPE|FUNCTION|VIEW)|TRUNCATE)\b/i.test(statement))
        return true;
      if (/^ALTER TYPE .* RENAME\b/i.test(statement)) return true;
      const table = statement.match(
        new RegExp(`ALTER TABLE (?:ONLY )?(?:IF EXISTS )?${name}`, "i"),
      )?.[1];
      // Bảng tạo ngay trong migration này: mã cũ chưa biết tới.
      if (!table || created.has(table)) return false;
      return (
        /\bDROP COLUMN\b|\bRENAME\b|\bSET NOT NULL\b|\bADD CONSTRAINT\b/i.test(
          statement,
        ) ||
        /\bALTER COLUMN \S+ (SET DATA )?TYPE\b/i.test(statement) ||
        statement
          .split(/,(?=\s*ADD COLUMN)/i)
          .some(
            (part) =>
              /ADD COLUMN.*\bNOT NULL\b/i.test(part) && !/DEFAULT/i.test(part),
          )
      );
    });
}

describe("migration tương thích ngược (AUD3-06)", () => {
  const files = readdirSync(DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name > LAST_EXEMPT)
    .map((entry) => entry.name);

  it.each(files)("%s", (file) => {
    const sql = readFileSync(`${DIR}/${file}/migration.sql`, "utf8");
    if (MARKER.test(sql)) return;
    expect(
      riskyStatements(sql),
      "Câu lệnh có thể làm hỏng bản trước khi quay lại: tách thành nhiều đợt, hoặc thêm dòng `-- @rollback safe|unsafe: <lý do>`",
    ).toEqual([]);
  });

  it("nhận ra câu lệnh phá tương thích, bỏ qua thay đổi chỉ thêm", () => {
    const risky = [
      'ALTER TABLE "Lesson" DROP COLUMN "plan";',
      'ALTER TABLE "Lesson" RENAME COLUMN "a" TO "b";',
      'ALTER TABLE "Lesson" ALTER COLUMN "a" SET NOT NULL;',
      'ALTER TABLE "Lesson" ALTER COLUMN "a" TYPE TEXT;',
      'ALTER TABLE "Lesson" ADD COLUMN "a" INTEGER NOT NULL;',
      'ALTER TABLE "Lesson" ADD COLUMN "x" INT DEFAULT 1, ADD COLUMN "a" INTEGER NOT NULL;',
      'ALTER TABLE "Lesson" ADD CONSTRAINT "c" CHECK ("a" > 0);',
      'DROP TABLE "Lesson";',
    ];
    for (const sql of risky) expect(riskyStatements(sql), sql).toHaveLength(1);
    const additive = [
      'ALTER TABLE "Lesson" ADD COLUMN "a" INTEGER NOT NULL DEFAULT 1;',
      'ALTER TABLE "Lesson" ADD COLUMN "a" TEXT; -- DROP TABLE "X"',
      'CREATE TABLE "New" ("id" TEXT); ALTER TABLE "New" ADD CONSTRAINT "fk" CHECK (true);',
      'CREATE INDEX "i" ON "Lesson"("a");',
    ];
    for (const sql of additive) expect(riskyStatements(sql), sql).toEqual([]);
  });
});
