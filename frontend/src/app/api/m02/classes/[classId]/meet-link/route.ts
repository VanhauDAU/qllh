import { m01ErrorResponse } from "@qllh/backend/m01";
import { createClassMeetLink } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";
import { getMeetActor } from "@/lib/meet-route";

/** Tạo link Google Meet làm link mặc định của lớp (ADR 0008, mục 6.3). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/meet-link">,
) {
  try {
    const actor = await getMeetActor(request);
    const { classId } = await context.params;
    return jsonResponse({
      data: await createClassMeetLink(actor, classId, await readJson(request), {
        idempotencyKey: idempotencyKey(request),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
