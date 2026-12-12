/**
 * Nội dung công khai và mã băm (ADR 0015). Mã băm chỉ để so sánh/no-op và gắn
 * bản xem trước với lệnh xác nhận, không phải quyền truy cập. Hàm SQL
 * `m04_public_hash()` phải cho cùng kết quả: danh sách buổi dùng nó để biết "có
 * sửa đổi chưa công bố" mà không tải chữ của từng buổi.
 */
import {
  normalizePublicText,
  programPublicContent,
  programPublicFields,
  type ProgramPublicContent,
} from "@qllh/domain";
import { sha256 } from "../../m01/shared";

function hashFields(values: readonly string[]) {
  return sha256(
    values
      .map(normalizePublicText)
      .map((value) => `${Buffer.byteLength(value, "utf8")}:${value}`)
      .join(""),
  );
}

export function programContentHash(content: Readonly<ProgramPublicContent>) {
  return hashFields(programPublicFields.map((field) => content[field]));
}

export function syllabusContentHash(overview: string) {
  return hashFields([overview]);
}

/** Cột công khai để SELECT — không bao giờ kèm `steps`/`teacherNote`. */
export const publicContentSelect = {
  title: true,
  objectives: true,
  content: true,
  preparation: true,
  studentNotes: true,
} as const;

/** Trích đoạn ngắn cho xem trước hàng loạt. */
export function programExcerpt(source: Readonly<ProgramPublicContent>) {
  const content = programPublicContent(source);
  const text =
    content.content ||
    content.objectives ||
    content.preparation ||
    content.studentNotes;
  const line = text.replace(/\s+/g, " ");
  return line.length > 140 ? `${line.slice(0, 139)}…` : line;
}
