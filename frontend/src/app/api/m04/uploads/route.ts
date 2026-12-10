import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createUpload } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Xin phiếu tải lên: dự trữ quota + URL ký (thiết kế M04 8.1). */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse(
      { data: await createUpload(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
