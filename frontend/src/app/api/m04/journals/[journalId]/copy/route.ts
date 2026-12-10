import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createJournal } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ journalId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const { targetLessonId } = (await readJson(request)) as {
      targetLessonId: string;
    };
    return jsonResponse({
      data: await createJournal(
        await getTeacherActor(request.headers, { mutation: true }),
        targetLessonId,
        { sourceJournalId: (await context.params).journalId },
        { idempotencyKey: idempotencyKey(request) },
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
