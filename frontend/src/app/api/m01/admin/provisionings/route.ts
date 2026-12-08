import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { manageTeacherProvisioning } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await manageTeacherProvisioning(actor, {
        provisioningId: String(body.provisioningId ?? ""),
        action: body.action === "CANCEL" ? "CANCEL" : "RESEND",
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
