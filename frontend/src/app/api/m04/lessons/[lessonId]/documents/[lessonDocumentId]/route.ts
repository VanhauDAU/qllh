import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { detachLessonDocument } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = {
  params: Promise<{ lessonId: string; lessonDocumentId: string }>;
};

/** Gỡ tài liệu khỏi buổi. */
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId, lessonDocumentId } = await context.params;
    return jsonResponse({
      data: await detachLessonDocument(actor, lessonId, lessonDocumentId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
