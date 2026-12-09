import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listFormVersions, publishFormVersion } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = RouteContext<"/api/m02/classes/[classId]/form-versions">;

export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await listFormVersions(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      { data: await publishFormVersion(actor, classId, body) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
