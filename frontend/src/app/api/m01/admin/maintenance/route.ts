import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { updateMaintenanceState } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    const mode = String(body.mode ?? "") as "OFF" | "READ_ONLY" | "BLOCK_ALL";
    return jsonResponse({
      data: await updateMaintenanceState(actor, {
        mode,
        reason: String(body.reason ?? ""),
        expectedVersion: Number(body.expectedVersion ?? 0),
        message:
          body.message && typeof body.message === "object"
            ? (body.message as Record<string, string>)
            : undefined,
        startsAt: body.startsAt ? new Date(String(body.startsAt)) : undefined,
        endsAt: body.endsAt ? new Date(String(body.endsAt)) : undefined,
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
