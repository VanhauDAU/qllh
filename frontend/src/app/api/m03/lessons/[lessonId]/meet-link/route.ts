import { m01ErrorResponse } from "@qllh/backend/m01";
import { createLessonMeetLink } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";
import { getMeetActor } from "@/lib/meet-route";

/** Tạo link Google Meet riêng cho một buổi (ADR 0008, mục 6.2). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m03/lessons/[lessonId]/meet-link">,
) {
  try {
    const actor = await getMeetActor(request);
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await createLessonMeetLink(
        actor,
        lessonId,
        await readJson(request),
        { idempotencyKey: idempotencyKey(request) },
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
