import {
  File,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
  type LucideIcon,
} from "lucide-react";
import {
  ALLOWED_EXTENSIONS,
  PURPOSE_RULES,
  type FormatGroup,
  type M04UploadPurpose,
} from "@qllh/domain";

/** Biểu tượng theo nhóm định dạng — dùng chung cho khay tải lên, xem trước, danh sách. */
export const FORMAT_ICON: Record<FormatGroup, LucideIcon> = {
  PDF: FileText,
  WORD: FileText,
  EXCEL: FileSpreadsheet,
  POWERPOINT: Presentation,
  TEXT: FileText,
  CSV: FileSpreadsheet,
  IMAGE: FileImage,
  GIF: FileImage,
  AUDIO: FileAudio,
  VIDEO: FileVideo,
};

export function formatIcon(group: FormatGroup | null | undefined): LucideIcon {
  return group ? FORMAT_ICON[group] : File;
}

/** Đuôi tệp nhận theo mục đích, ví dụ `[".pdf", ".docx", …]`. */
export function acceptedExtensions(purpose: M04UploadPurpose) {
  const groups = PURPOSE_RULES[purpose].groups;
  return Object.entries(ALLOWED_EXTENSIONS)
    .filter(([, rule]) => groups.includes(rule.group))
    .map(([extension]) => `.${extension}`);
}
