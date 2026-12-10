import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { startJournalEdit } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ journalId: string; revisionId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const body = (await readJson(request)) as { expectedVersion: number };
    const { journalId, revisionId } = await context.params;
    return jsonResponse({
      data: await startJournalEdit(
        await getTeacherActor(request.headers, { mutation: true }),
        journalId,
        body.expectedVersion,
        revisionId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
