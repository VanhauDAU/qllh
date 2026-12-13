import { portalSubdomains } from "@qllh/domain/server";
import { toPortalPath, type PortalKey } from "./paths";

/** Link từ trang công khai sang cổng dùng origin đích để trình duyệt tự điều hướng. */
export function portalHref(portal: PortalKey, path = "/") {
  const origin = portalSubdomains()?.portals[portal];
  return origin ? `${origin}${path}` : toPortalPath(portal, path);
}

export function loginHref() {
  return `${portalSubdomains()?.origin ?? ""}/login`;
}
