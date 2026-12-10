import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createJournalTemplate, listJournalTemplates } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";
export async function GET(request: Request) {
  try {
    return jsonResponse({
      data: await listJournalTemplates(await getTeacherActor(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    return jsonResponse({
      data: await createJournalTemplate(
        await getTeacherActor(request.headers, { mutation: true }),
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
