export const portalPaths = {
  student: "/hocvien",
  teacher: "/giaovien",
  admin: "/admin",
} as const;

export type PortalKey = keyof typeof portalPaths;
