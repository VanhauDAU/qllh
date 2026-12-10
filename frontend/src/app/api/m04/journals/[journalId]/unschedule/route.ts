import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { unscheduleJournal } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ journalId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    const body = (await readJson(request)) as { expectedVersion: number };
    return jsonResponse({
      data: await unscheduleJournal(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).journalId,
        body.expectedVersion,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
