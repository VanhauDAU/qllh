import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import {
  completeClassImageUpload,
  createClassImageUpload,
  getClassImageUpload,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    const assetId = new URL(request.url).searchParams.get("assetId") ?? "";
    return jsonResponse({
      data: await getClassImageUpload(actor, classId, assetId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse(
      {
        data: await createClassImageUpload(
          actor,
          classId,
          await readJson(request),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    const body = (await readJson(request)) as { assetId?: unknown };
    return jsonResponse({
      data: await completeClassImageUpload(
        actor,
        classId,
        String(body.assetId ?? ""),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
