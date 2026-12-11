import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { listFeedbackInbox } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Trang "Cần nhận xét": buổi chờ nhận xét qua mọi lớp. */
export async function GET(request: Request) {
  try {
    return jsonResponse({
      data: await listFeedbackInbox(await getTeacherActor(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
