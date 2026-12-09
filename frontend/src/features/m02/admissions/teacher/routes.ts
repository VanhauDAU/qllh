import type { SearchParams } from "@/features/portals/admin/types";

/** Các tab của trang Tuyển sinh (`/giaovien/tuyen-sinh?tab=`). */
export const admissionsTabs = [
  "overview",
  "applications",
  "waitlist",
  "invitations",
  "history",
] as const;
export type AdmissionsTab = (typeof admissionsTabs)[number];

export const ADMISSIONS_PATH = "/giaovien/tuyen-sinh";

/** Link tới một tab của trang Tuyển sinh; bỏ tham số rỗng. */
export function admissionsHref(
  tab: AdmissionsTab,
  query: Record<string, string | undefined> = {},
) {
  const params = new URLSearchParams();
  if (tab !== "overview") params.set("tab", tab);
  for (const [key, value] of Object.entries(query))
    if (value) params.set(key, value);
  const text = params.toString();
  return text ? `${ADMISSIONS_PATH}?${text}` : ADMISSIONS_PATH;
}

/**
 * Chọn tab từ URL, giữ link cũ: `?tab=all|pending` (đã gộp vào Đơn đăng ký),
 * `?tab=forms` (form cài trong từng lớp), và `?status=`/`?id=`/`?q=` không có tab.
 */
export function resolveAdmissionsTab(query: SearchParams): AdmissionsTab {
  const tab = query.tab;
  if (admissionsTabs.includes(tab as AdmissionsTab))
    return tab as AdmissionsTab;
  if (tab === "all" || tab === "pending") return "applications";
  if (tab === "forms") return "overview";
  return query.status || query.id || query.q || query.cursor
    ? "applications"
    : "overview";
}

export type RoutePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** `/giaovien/loi-moi` cũ → tab Lời mời/Danh sách chờ, giữ bộ lọc trên URL. */
export function legacyInvitationsHref(
  query: Record<string, string | string[] | undefined>,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (typeof value === "string") params.set(key, value);
  params.set("tab", query.tab === "waitlist" ? "waitlist" : "invitations");
  return `${ADMISSIONS_PATH}?${params}`;
}
