import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { exportClassCredentialsCsv } from "@qllh/services";

/** CSV tài khoản học viên của lớp (mật khẩu tạm còn hiệu lực), mở bằng Excel. */
export async function GET(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/accounts/export.csv">,
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    const loginUrl = `${process.env.BETTER_AUTH_URL ?? new URL(request.url).origin}/login`;
    const { filename, csv } = await exportClassCredentialsCsv(
      actor,
      classId,
      loginUrl,
    );
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
