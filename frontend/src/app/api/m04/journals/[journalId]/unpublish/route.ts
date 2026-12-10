import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { unpublishJournal } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ journalId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await unpublishJournal(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).journalId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
