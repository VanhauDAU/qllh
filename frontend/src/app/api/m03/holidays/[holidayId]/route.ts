import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { deleteHoliday } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ holidayId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    await readJson(request);
    const { holidayId } = await context.params;
    return jsonResponse({ data: await deleteHoliday(actor, holidayId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
