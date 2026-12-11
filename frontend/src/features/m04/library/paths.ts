/** Đường dẫn kho tài liệu dùng được trong cả Server và Client Components. */
export const LIBRARY_BASE = "/giaovien/tai-lieu";

export const documentHref = (id: string) =>
  `${LIBRARY_BASE}/${encodeURIComponent(id)}`;

/** Cookie nhớ chế độ xem Thẻ/Danh sách (đọc ở máy chủ để không nháy giao diện). */
export const LIBRARY_LAYOUT_COOKIE = "library-layout";

export type LibraryLayout = "list" | "grid";

export const parseLibraryLayout = (value: string | undefined): LibraryLayout =>
  value === "grid" ? "grid" : "list";
