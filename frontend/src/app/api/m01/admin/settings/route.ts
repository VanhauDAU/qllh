import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { updateSystemSetting } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function PATCH(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await updateSystemSetting(actor, {
        key: String(body.key ?? ""),
        value: body.value,
        reason: String(body.reason ?? ""),
        expectedVersion:
          body.expectedVersion === undefined
            ? undefined
            : Number(body.expectedVersion),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
