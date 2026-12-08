export const portalPaths = {
  student: "/hocvien",
  teacher: "/giaovien",
  admin: "/admin",
} as const;

export type PortalKey = keyof typeof portalPaths;

export const portalRoles = {
  student: "STUDENT",
  teacher: "TEACHER",
  admin: "ADMIN",
} as const;

export function portalPathForRole(role: "STUDENT" | "TEACHER" | "ADMIN") {
  if (role === "ADMIN") return portalPaths.admin;
  if (role === "TEACHER") return portalPaths.teacher;
  return portalPaths.student;
}
