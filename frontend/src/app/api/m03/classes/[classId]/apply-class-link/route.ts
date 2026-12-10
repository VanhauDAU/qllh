import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { applyClassLinkToLessons } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Áp link mặc định của lớp cho buổi tương lai chưa ghi đè (`dryRun` để đếm). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m03/classes/[classId]/apply-class-link">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    return jsonResponse({
      data: await applyClassLinkToLessons(
        actor,
        classId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
