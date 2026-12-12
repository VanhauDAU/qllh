import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { createMemberUpload } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Học viên xin phiếu tải tệp bài nộp (thiết kế M05 8.5); phải đã mở nháp. */
export async function POST(request: Request) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    return jsonResponse(
      { data: await createMemberUpload(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
