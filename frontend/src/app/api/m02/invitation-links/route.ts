import { m01ErrorResponse } from "@qllh/backend/m01";
import { requestId } from "@qllh/backend/m02";
import { tokenSchema } from "@qllh/domain";
import { openInvitationLink } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Xem lời mời bằng token (POST để token không nằm trong URL log). */
export async function POST(request: Request) {
  try {
    const { token } = tokenSchema.parse(await readJson(request));
    return jsonResponse({
      data: await openInvitationLink(token, requestId(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
