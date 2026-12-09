import type { MessageKey } from "@qllh/i18n";
import type { PortalKey } from "../paths";

export const portalLongLabel: Record<PortalKey, MessageKey> = {
  admin: "portalAdminLong",
  teacher: "portalTeacherLong",
  student: "portalStudentLong",
};

export const portalRoleLabel: Record<PortalKey, MessageKey> = {
  admin: "portalAdmin",
  teacher: "portalTeacher",
  student: "portalStudent",
};
