import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { reconfirmMyAbsence } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ requestId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { requestId } = await context.params;
    return jsonResponse({
      data: await reconfirmMyAbsence(actor, requestId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
