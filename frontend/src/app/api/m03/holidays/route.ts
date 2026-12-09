import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createHoliday, listHolidays } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Ngày nghỉ hệ thống + workspace theo năm (Q08). */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    const year = new URL(request.url).searchParams.get("year");
    return jsonResponse({ data: await listHolidays(actor, { year }) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await createHoliday(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
