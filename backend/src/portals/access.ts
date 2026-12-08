import { DomainError, type Role } from "@qllh/domain";
import { getM01Actor } from "../m01";

export async function getPortalAccess(headers: Headers, expectedRole: Role) {
  let actor;
  try {
    actor = await getM01Actor(headers);
  } catch (error) {
    if (
      error instanceof DomainError &&
      (error.code === "UNAUTHENTICATED" || error.code === "ACCOUNT_NOT_ACTIVE")
    )
      return { kind: "guest" } as const;
    throw error;
  }

  if (actor.role !== expectedRole)
    return { kind: "other-portal", role: actor.role } as const;
  if (expectedRole === "ADMIN" && !actor.twoFactorEnabled)
    return { kind: "two-factor-setup" } as const;
  return { kind: "ready" } as const;
}
