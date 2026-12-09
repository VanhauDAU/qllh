import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteDraftClass, getClassDetail, updateClass } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await getClassDetail(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await updateClass(actor, classId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await deleteDraftClass(actor, classId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
