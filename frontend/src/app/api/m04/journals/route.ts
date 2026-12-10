import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listJournals } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return jsonResponse({
      data: await listJournals(await getTeacherActor(request.headers), {
        classId: params.get("classId") ?? undefined,
        lessonId: params.get("lessonId") ?? undefined,
        status: params.get("status") ?? undefined,
        q: params.get("q") ?? undefined,
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
