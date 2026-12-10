import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { DomainError } from "@qllh/domain";

/**
 * Endpoint tạo link Meet chỉ dành cho giáo viên chủ workspace. Vai trò khác
 * nhận 404 như đối tượng ngoài phạm vi (GM-T10), không lộ endpoint tồn tại.
 */
export async function getMeetActor(request: Request) {
  try {
    return await getTeacherActor(request.headers, { mutation: true });
  } catch (error) {
    if (error instanceof DomainError && error.code === "FORBIDDEN")
      throw new DomainError("NOT_FOUND", undefined, 404);
    throw error;
  }
}
