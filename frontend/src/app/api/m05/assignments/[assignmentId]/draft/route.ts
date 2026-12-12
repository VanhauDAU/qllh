import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import {
  discardAssignmentRevision,
  getAssignmentEditor,
  saveAssignmentDraft,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Dữ liệu trình soạn. */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await getAssignmentEditor(actor, assignmentId),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tự lưu đề nháp hoặc bản sửa đề (`expectedVersion`). */
export async function PUT(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await saveAssignmentDraft(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Bỏ bản sửa đề chưa đăng. */
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse({
      data: await discardAssignmentRevision(
        actor,
        assignmentId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
