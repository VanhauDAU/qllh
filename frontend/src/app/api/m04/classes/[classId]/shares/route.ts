import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listClassShares } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };

/** Tài liệu đã chia sẻ cho lớp. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({
      data: await listClassShares(
        actor,
        classId,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
