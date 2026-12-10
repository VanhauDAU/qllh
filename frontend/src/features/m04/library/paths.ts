/** Đường dẫn kho tài liệu dùng được trong cả Server và Client Components. */
export const LIBRARY_BASE = "/giaovien/tai-lieu";

export const documentHref = (id: string) =>
  `${LIBRARY_BASE}/${encodeURIComponent(id)}`;
