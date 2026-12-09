import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { changeClassCapacity } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
export async function POST(
  request: Request,
  context: { params: Promise<{ classId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await changeClassCapacity(actor, classId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
