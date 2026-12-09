import { getTranslations } from "next-intl/server";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@qllh/ui/components/pagination";

type Params = Record<string, string | undefined>;

function hrefFor(basePath: string, params: Params, page: number) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value && key !== "page") search.set(key, value);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

function pageWindow(page: number, pageCount: number) {
  const pages = new Set([1, pageCount, page - 1, page, page + 1]);
  return [...pages]
    .filter((value) => value >= 1 && value <= pageCount)
    .sort((a, b) => a - b);
}

/** Phân trang bằng link GET để giữ bộ lọc trên URL và chạy được không cần JS. */
export async function ListPagination({
  basePath,
  params,
  page,
  pageCount,
  total,
}: {
  basePath: string;
  params: Params;
  page: number;
  pageCount: number;
  total: number;
}) {
  const t = await getTranslations();
  const pages = pageWindow(page, pageCount);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row">
      <p>{t("listTotal", { total })}</p>
      {pageCount > 1 ? (
        <Pagination
          aria-label={t("listPagination")}
          className="mx-0 w-auto justify-end"
        >
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href={hrefFor(basePath, params, Math.max(page - 1, 1))}
                text={t("listPrevious")}
                aria-label={t("listPrevious")}
                aria-disabled={page <= 1}
                className={
                  page <= 1 ? "pointer-events-none opacity-50" : undefined
                }
              />
            </PaginationItem>
            {pages.map((value, index) => (
              <PaginationItem key={value}>
                {index > 0 && value - pages[index - 1] > 1 ? (
                  <PaginationEllipsis />
                ) : null}
                <PaginationLink
                  href={hrefFor(basePath, params, value)}
                  isActive={value === page}
                >
                  {value}
                </PaginationLink>
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                href={hrefFor(basePath, params, Math.min(page + 1, pageCount))}
                text={t("listNext")}
                aria-label={t("listNext")}
                aria-disabled={page >= pageCount}
                className={
                  page >= pageCount
                    ? "pointer-events-none opacity-50"
                    : undefined
                }
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      ) : null}
    </div>
  );
}
