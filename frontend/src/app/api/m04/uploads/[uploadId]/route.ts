import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { cancelUpload, getUploadStatus } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ uploadId: string }> };

/** Trạng thái lượt tải lên (khay tải lên hỏi lại khi đang xử lý). */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { uploadId } = await context.params;
    return jsonResponse({ data: await getUploadStatus(actor, uploadId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Hủy lượt còn đang tải (trả dự trữ, xóa phần đã tải). */
export async function DELETE(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { uploadId } = await context.params;
    return jsonResponse({ data: await cancelUpload(actor, uploadId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
