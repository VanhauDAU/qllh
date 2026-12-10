import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { withdrawMyDispute } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ disputeId: string }> };

/** Học viên rút đối soát điểm danh đang mở của mình. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { disputeId } = await context.params;
    return jsonResponse({
      data: await withdrawMyDispute(actor, disputeId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
