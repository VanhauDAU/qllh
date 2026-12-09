import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { createSystemHoliday, listSystemHolidays } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Ngày nghỉ hệ thống do Admin quản lý (Q08). */
export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    const year = new URL(request.url).searchParams.get("year");
    return jsonResponse({ data: await listSystemHolidays(actor, { year }) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    return jsonResponse({
      data: await createSystemHoliday(actor, await readJson(request)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
