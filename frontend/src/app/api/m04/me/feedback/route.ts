import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getMyLessonFeedback } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Học viên: nhận xét đã gửi của một lớp mình học (`?membershipId=`). */
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return jsonResponse({
      data: await getMyLessonFeedback(
        await getStudentActor(request.headers),
        params.get("membershipId") ?? "",
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
