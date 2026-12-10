import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { attachLessonDocuments, listLessonDocuments } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };

/** Tài liệu của buổi. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { lessonId } = await context.params;
    return jsonResponse({ data: await listLessonDocuments(actor, lessonId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Gắn tài liệu vào buổi. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse(
      {
        data: await attachLessonDocuments(
          actor,
          lessonId,
          await readJson(request),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
