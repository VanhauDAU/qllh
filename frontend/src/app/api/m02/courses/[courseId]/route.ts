import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteCourse, getCourse, updateCourse } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { courseId } = await context.params;
    return jsonResponse({ data: await getCourse(actor, courseId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { courseId } = await context.params;
    return jsonResponse({
      data: await updateCourse(actor, courseId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ courseId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { courseId } = await context.params;
    return jsonResponse({
      data: await deleteCourse(actor, courseId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
