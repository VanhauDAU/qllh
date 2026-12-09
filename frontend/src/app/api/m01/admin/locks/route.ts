import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { lockUser, releaseAccountLock } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

async function admin(request: Request) {
  return getAdminActor(request.headers, {
    freshMinutes: 10,
  });
}

export async function POST(request: Request) {
  try {
    return jsonResponse({
      data: await lockUser(await admin(request), await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await releaseAccountLock(await admin(request), {
        lockId: String(body.lockId ?? ""),
        reason: String(body.reason ?? ""),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
