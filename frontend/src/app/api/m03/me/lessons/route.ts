import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { memberCalendar, memberClassLessons } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

/** Lịch của học viên (`from`–`to`), hoặc lịch một lớp theo `membershipId`. */
export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    const params = new URL(request.url).searchParams;
    const membershipId = params.get("membershipId");
    return jsonResponse({
      data: membershipId
        ? await memberClassLessons(actor, membershipId)
        : await memberCalendar(actor, {
            from: params.get("from") ?? undefined,
            to: params.get("to") ?? undefined,
          }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
