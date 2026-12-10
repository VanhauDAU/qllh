import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteJournal, getJournal } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ journalId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getJournal(
        await getTeacherActor(request.headers),
        (await context.params).journalId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const raw = (await readJson(request)) as { expectedVersion: number };
    return jsonResponse({
      data: await deleteJournal(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).journalId,
        raw.expectedVersion,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
