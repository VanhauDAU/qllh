import { getAuth } from "@qllh/backend/auth";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { prepareAdminPasswordReset } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** ADMIN-013: Admin chỉ gửi link đặt lại; không xem hay tự đặt mật khẩu. */
export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, { freshMinutes: 10 });
    const body = (await readJson(request)) as Record<string, unknown>;
    const { email } = await prepareAdminPasswordReset(actor, {
      userId: String(body.userId ?? ""),
      reason: String(body.reason ?? ""),
    });
    await getAuth().api.requestPasswordReset({
      body: { email, redirectTo: "/reset-password" },
    });
    return jsonResponse({ data: { sent: true } });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
