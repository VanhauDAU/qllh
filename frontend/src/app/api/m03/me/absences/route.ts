import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { listMyAbsences, submitAbsences } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";
export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    return jsonResponse({
      data: await listMyAbsences(
        actor,
        new URL(request.url).searchParams.get("membershipId") ?? "",
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function POST(request: Request) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    return jsonResponse({
      data: await submitAbsences(actor, await readJson(request), {
        idempotencyKey: idempotencyKey(request),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
