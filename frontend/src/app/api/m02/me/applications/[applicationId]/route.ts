import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { updateMyApplication, withdrawMyApplication } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = RouteContext<"/api/m02/me/applications/[applicationId]">;

export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { applicationId } = await context.params;
    const body = await readJson(request);
    return jsonResponse({
      data: await updateMyApplication(actor, applicationId, body),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { applicationId } = await context.params;
    await readJson(request);
    return jsonResponse({
      data: await withdrawMyApplication(actor, applicationId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
