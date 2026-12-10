import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { DomainError } from "@qllh/domain";
import { approveApplicationAndEnrol } from "@qllh/backend/m02";
import {
  noteApplication,
  rejectApplication,
  restoreApplication,
  waitlistApplication,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Actor = Awaited<ReturnType<typeof getTeacherActor>>;
const actions: Record<
  string,
  (actor: Actor, id: string, body: unknown) => Promise<unknown>
> = {
  approve: approveApplicationAndEnrol,
  reject: rejectApplication,
  waitlist: (actor, id) => waitlistApplication(actor, id),
  restore: (actor, id) => restoreApplication(actor, id),
  note: noteApplication,
};

export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/applications/[applicationId]/[action]">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { applicationId, action } = await context.params;
    const handler = actions[action];
    if (!handler) throw new DomainError("NOT_FOUND", undefined, 404);
    const body = await readJson(request);
    return jsonResponse({ data: await handler(actor, applicationId, body) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
