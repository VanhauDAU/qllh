import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { approveTeacherReferral, reviewTeacherReferral } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    if (body.decision === "APPROVE")
      return jsonResponse({
        data: await approveTeacherReferral(actor, {
          referralId: body.referralId,
          workspaceSlug: body.workspaceSlug,
          storageBytes: body.storageBytes,
        }),
      });
    return jsonResponse({
      data: await reviewTeacherReferral(actor, {
        referralId: String(body.referralId ?? ""),
        decision: "REJECT",
        reason: String(body.reason ?? ""),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
