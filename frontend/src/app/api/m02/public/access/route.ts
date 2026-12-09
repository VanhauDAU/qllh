import { m01ErrorResponse } from "@qllh/backend/m01";
import {
  applicantCookie,
  clearApplicantCookie,
  requestId,
} from "@qllh/backend/m02";
import { tokenSchema } from "@qllh/domain";
import { openApplicationAccess } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Đổi liên kết email (một lần) lấy cookie phiên khách 30 phút. */
export async function POST(request: Request) {
  try {
    const { token } = tokenSchema.parse(await readJson(request));
    const session = await openApplicationAccess(
      token,
      requestId(request.headers),
    );
    return jsonResponse(
      { data: { ok: true } },
      {
        headers: {
          "set-cookie": applicantCookie(session.value, session.expiresAt),
        },
      },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Thoát phiên khách. */
export async function DELETE() {
  return jsonResponse(
    { data: { ok: true } },
    { headers: { "set-cookie": clearApplicantCookie() } },
  );
}
