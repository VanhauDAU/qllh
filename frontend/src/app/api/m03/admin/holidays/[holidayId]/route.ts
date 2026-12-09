import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { deleteSystemHoliday } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ holidayId: string }> },
) {
  try {
    const actor = await getAdminActor(request.headers);
    await readJson(request);
    const { holidayId } = await context.params;
    return jsonResponse({ data: await deleteSystemHoliday(actor, holidayId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
