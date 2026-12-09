import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { openMyDispute } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
export async function POST(request: Request) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await openMyDispute(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
