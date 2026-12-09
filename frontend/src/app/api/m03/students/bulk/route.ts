import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";
import { bulkStudents } from "@qllh/services";
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await bulkStudents(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
