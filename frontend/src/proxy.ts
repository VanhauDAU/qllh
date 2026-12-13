import { NextResponse, type NextRequest } from "next/server";
import { portalPaths, type PortalKey } from "@qllh/domain/portal-paths";
import { portalSubdomains } from "@qllh/domain/server";

const portals = Object.keys(portalPaths) as PortalKey[];

function atPath(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`);
}

function sharedPage(path: string, portal: PortalKey) {
  if (path === "/activate") return portal === "student";
  if (atPath(path, "/two-factor")) return portal !== "admin";
  if (path === "/loi-moi") return portal === "admin";
  if (atPath(path, "/don-dang-ky"))
    return portal !== "student" || path !== "/don-dang-ky";
  return (
    /^\/[^/]+\/lop\/[^/]+$/.test(path) ||
    [
      "/activate-admin",
      "/chinh-sach-bao-mat",
      "/forgot-password",
      "/preview",
      "/reset-password",
      "/role-change",
    ].some((prefix) => atPath(path, prefix))
  );
}

export function proxy(request: NextRequest) {
  const domains = portalSubdomains();
  if (!domains) return;

  const host = request.headers.get("host")?.toLowerCase();
  const portal = portals.find(
    (key) => new URL(domains.portals[key]).host === host,
  );
  if (!portal && host !== new URL(domains.origin).host) return;

  const { pathname, search } = request.nextUrl;
  const legacy = portals.find((key) => atPath(pathname, portalPaths[key]));
  const isRead = request.method === "GET" || request.method === "HEAD";
  if (legacy) {
    if (!isRead) return;
    const target = new URL(domains.portals[legacy]);
    target.pathname = pathname.slice(portalPaths[legacy].length) || "/";
    target.search = search;
    return NextResponse.redirect(target);
  }

  if (!portal) return;
  if (atPath(pathname, "/login")) {
    if (isRead)
      return NextResponse.redirect(
        new URL(`${pathname}${search}`, domains.origin),
      );
    return;
  }
  // Các trang dùng chung giữ nguyên đường dẫn. API, health check và tài nguyên
  // tĩnh đi thẳng vào Next để giữ request cùng origin với cổng đang mở.
  if (sharedPage(pathname, portal)) return;

  const internal = request.nextUrl.clone();
  internal.pathname = `${portalPaths[portal]}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(internal);
}

export const config = {
  matcher: [
    "/((?!api(?:/|$)|_next(?:/|$)|health/(?:live|ready)(?:/|$)|brand/|mascot/|login/[^/]+\\.[^/]+$|[^/]+\\.[^/]+$).*)",
  ],
};
