import { portalPaths, type PortalKey } from "@qllh/domain/portal-paths";

export { portalPaths, type PortalKey };

/** Đưa đường dẫn cổng về dạng nội bộ để so với cấu hình menu và API. */
export function toPortalPath(portal: PortalKey, pathname: string) {
  const prefix = portalPaths[portal];
  if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return pathname;
  return pathname === "/" ? prefix : `${prefix}${pathname}`;
}

export const portalRoles = {
  student: "STUDENT",
  teacher: "TEACHER",
  admin: "ADMIN",
} as const;

export function portalForRole(
  role: "STUDENT" | "TEACHER" | "ADMIN",
): PortalKey {
  if (role === "ADMIN") return "admin";
  if (role === "TEACHER") return "teacher";
  return "student";
}
