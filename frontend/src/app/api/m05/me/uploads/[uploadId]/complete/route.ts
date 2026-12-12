import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { completeMemberUpload } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ uploadId: string }> };

/** Báo đã tải xong: kiểm byte rồi chuyển sang xác minh (thiết kế 8.2). */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { uploadId } = await context.params;
    return jsonResponse({
      data: await completeMemberUpload(
        actor,
        uploadId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
