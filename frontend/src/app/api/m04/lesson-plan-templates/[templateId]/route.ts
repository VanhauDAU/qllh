import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import {
  deletePlanTemplate,
  getPlanTemplate,
  updatePlanTemplate,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ templateId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getPlanTemplate(
        await getTeacherActor(request.headers),
        (await context.params).templateId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Đổi tên/nội dung mẫu (`expectedVersion`). */
export async function PATCH(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await updatePlanTemplate(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).templateId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await deletePlanTemplate(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).templateId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
