import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { copyAssignment } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };

/** Nhân bản thành bài nháp mới, có thể sang lớp khác. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { assignmentId } = await context.params;
    return jsonResponse(
      {
        data: await copyAssignment(
          actor,
          assignmentId,
          await readJson(request),
          { idempotencyKey: idempotencyKey(request) },
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
