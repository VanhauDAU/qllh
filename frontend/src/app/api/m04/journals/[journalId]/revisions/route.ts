import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getJournalRevisions } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";
type Context = { params: Promise<{ journalId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getJournalRevisions(
        await getTeacherActor(request.headers),
        (await context.params).journalId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
