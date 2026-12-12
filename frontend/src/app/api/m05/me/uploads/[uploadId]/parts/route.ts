import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { signMemberUploadParts } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ uploadId: string }> };

/** Xin thêm URL ký cho các phần multipart. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { uploadId } = await context.params;
    return jsonResponse({
      data: await signMemberUploadParts(
        actor,
        uploadId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
