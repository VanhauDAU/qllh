import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { MessageKey } from "@qllh/i18n";

/**
 * Tiêu đề tab trình duyệt. Layout gốc đặt mẫu `%s · BichTaiEDU`, nên trang chỉ
 * trả phần tên riêng. Mọi `page.tsx` phải export `metadata` hoặc
 * `generateMetadata` (kiểm bởi `tests/unit/page-metadata.test.ts`).
 * File này phải nhẹ (layout gốc import nó): phần cần backend nằm ở
 * `teacher-page-title.ts`.
 */
export const APP_NAME = "BichTaiEDU";
export const TITLE_TEMPLATE = `%s · ${APP_NAME}`;

/** Khóa dịch được phép làm tiêu đề; gồm cả khóa lồng như `mascot.preview.title`. */
export type TitleKey = MessageKey | `${MessageKey}.${string}`;

/** Ghép các phần tiêu đề (bỏ phần rỗng), ví dụ "Lớp A · Cổng giáo viên". */
export function joinTitle(...parts: Array<string | null | undefined>) {
  return parts.filter((part) => part?.trim()).join(" · ");
}

/** Dịch một khóa thành tiêu đề theo ngôn ngữ đang chọn (cookie `locale`). */
export async function translateTitle(key: TitleKey) {
  const t = await getTranslations();
  return t(key as MessageKey);
}

/** Dùng `export const generateMetadata = titleFrom("navCourses")` trong page. */
export function titleFrom(key: TitleKey) {
  return async (): Promise<Metadata> => ({
    title: await translateTitle(key),
  });
}

/** Mục không tồn tại sẽ `notFound()` trong page; tiêu đề rơi về mặc định. */
export async function sectionTitleMetadata(
  key: TitleKey | undefined,
): Promise<Metadata> {
  return key ? { title: await translateTitle(key) } : {};
}
