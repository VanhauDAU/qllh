import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { listMyDocuments } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Tài liệu học viên đọc được (mọi lớp hoặc một membership). */
export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    return jsonResponse({
      data: await listMyDocuments(
        actor,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
