import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { sendFeedback } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };
/** Gửi nhận xét cho học viên: `{ items: [{ membershipId, expectedVersion }] }`. */
export async function POST(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await sendFeedback(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).lessonId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
