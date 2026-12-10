import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { updateJournalTemplate, deleteJournalTemplate } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
type Context = { params: Promise<{ templateId: string }> };
export async function PATCH(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await updateJournalTemplate(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).templateId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function DELETE(request: Request, context: Context) {
  try {
    const body = (await readJson(request)) as { expectedVersion: number };
    return jsonResponse({
      data: await deleteJournalTemplate(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).templateId,
        body.expectedVersion,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
