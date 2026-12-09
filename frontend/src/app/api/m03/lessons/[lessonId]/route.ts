import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteDraftLesson, getLesson, updateLesson } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ lessonId: string }> };

/** Chi tiết buổi (link đầy đủ, ghi chú riêng, lịch sử thay đổi). */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { lessonId } = await context.params;
    return jsonResponse({ data: await getLesson(actor, lessonId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Sửa buổi theo phạm vi; `dryRun` để xem trước tác động (mục 8.4). */
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await updateLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Xóa buổi nháp không phụ thuộc. */
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { lessonId } = await context.params;
    return jsonResponse({
      data: await deleteDraftLesson(actor, lessonId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
