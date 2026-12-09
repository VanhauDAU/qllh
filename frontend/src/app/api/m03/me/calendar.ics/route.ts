import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { memberCalendarIcs } from "@qllh/services";

/** Tệp `.ics` lịch học của chính học viên (SCHEDULE-055) — không có link họp. */
export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    const origin = new URL(request.url).origin;
    const body = await memberCalendarIcs(actor, {
      baseUrl: origin,
      calendarName: "QLLH",
    });
    return new Response(body, {
      headers: {
        "content-type": "text/calendar; charset=utf-8",
        "content-disposition": 'attachment; filename="lich-hoc.ics"',
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
