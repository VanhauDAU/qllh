import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { copyDocument } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ documentId: string }> };

/** Sao chép tài liệu. */
export async function POST(request: Request, context: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { documentId } = await context.params;
    return jsonResponse(
      {
        data: await copyDocument(actor, documentId, await readJson(request), {
          idempotencyKey: idempotencyKey(request),
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
