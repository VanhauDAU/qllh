/** Query string của trang Admin; mọi bộ lọc đều nằm trên URL. */
export type SearchParams = Record<string, string | undefined>;

/** Next trả mảng khi tham số lặp lại; màn hình chỉ cần giá trị đầu. */
export async function flattenSearchParams(
  searchParams: Promise<Record<string, string | string[] | undefined>>,
): Promise<SearchParams> {
  return Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ]),
  );
}
