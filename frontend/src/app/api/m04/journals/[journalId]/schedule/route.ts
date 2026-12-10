import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { m04Error } from "@qllh/services";
type Context = { params: Promise<{ journalId: string }> };
export async function POST(request: Request, context: Context) {
  try {
    await getTeacherActor(request.headers, { mutation: true });
    await context.params;
    throw m04Error("JOURNAL_NOT_PUBLISHABLE", {
      reasons: ["SCHEDULER_UNAVAILABLE"],
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
