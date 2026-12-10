import { DomainError, type Role } from "@qllh/domain";
import { getM01Actor } from "../m01";

type Actor = Awaited<ReturnType<typeof getM01Actor>>;

/**
 * Phân loại quyền vào cổng từ một hàm đọc actor. Frontend truyền hàm đã bọc
 * `cache` của React để layout, trang và metadata chỉ đọc phiên một lần mỗi
 * request.
 */
export async function resolvePortalAccess(
  loadActor: () => Promise<Actor>,
  expectedRole: Role,
) {
  let actor;
  try {
    actor = await loadActor();
  } catch (error) {
    if (
      error instanceof DomainError &&
      (error.code === "UNAUTHENTICATED" || error.code === "ACCOUNT_NOT_ACTIVE")
    )
      return { kind: "guest" } as const;
    // Tài khoản Student do giáo viên cấp: đổi mật khẩu tạm trước (ADR 0009).
    if (
      error instanceof DomainError &&
      error.code === "PASSWORD_CHANGE_REQUIRED"
    )
      return { kind: "password-change-required" } as const;
    throw error;
  }

  if (actor.role !== expectedRole)
    return { kind: "other-portal", role: actor.role } as const;
  if (expectedRole === "ADMIN" && !actor.twoFactorEnabled)
    return { kind: "two-factor-setup" } as const;
  return { kind: "ready" } as const;
}

export async function getPortalAccess(headers: Headers, expectedRole: Role) {
  return resolvePortalAccess(() => getM01Actor(headers), expectedRole);
}
