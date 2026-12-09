import { m01ErrorResponse } from "@qllh/backend/m01";
import { requestId } from "@qllh/backend/m02";
import { tokenSchema } from "@qllh/domain";
import { verifyApplication } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const { token } = tokenSchema.parse(await readJson(request));
    return jsonResponse({
      data: await verifyApplication(token, requestId(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
