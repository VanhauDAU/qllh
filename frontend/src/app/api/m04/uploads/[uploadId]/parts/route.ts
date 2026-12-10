import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { signUploadParts } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ uploadId: string }> };

/** Xin thêm URL ký cho các phần multipart. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { uploadId } = await context.params;
    return jsonResponse({
      data: await signUploadParts(actor, uploadId, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
