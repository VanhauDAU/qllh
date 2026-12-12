import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import {
  deleteAssignment,
  getAssignment,
  updateAssignmentSettings,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId } = await context.params;
    return jsonResponse({ data: await getAssignment(actor, assignmentId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Đổi loại, buổi, hình thức nộp của bài đã giao. */
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await updateAssignmentSettings(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Xóa hẳn bài nháp chưa từng công bố (`expectedVersion`). */
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await deleteAssignment(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
