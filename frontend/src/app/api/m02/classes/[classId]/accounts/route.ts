import { m01ErrorResponse } from "@qllh/backend/m01";
import { provisionStudents } from "@qllh/backend/m02";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listClassCredentials } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Danh sách tài khoản giáo viên đã cấp cho lớp, kèm mật khẩu tạm còn hiệu lực. */
export async function GET(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/accounts">,
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse(
      { data: await listClassCredentials(actor, classId) },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Cấp tài khoản (mật khẩu tạm) và thêm vào lớp ngay (ADR 0009). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/accounts">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      { data: await provisionStudents(actor, classId, body) },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
