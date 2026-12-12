import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { submitStudentAssignment } from "../../../../../../../../../backend/services/src/m05/submissions/student";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const { id } = await params;
    return jsonResponse({
      data: await submitStudentAssignment(actor, id, await readJson(request), {
        idempotencyKey: idempotencyKey(request),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
