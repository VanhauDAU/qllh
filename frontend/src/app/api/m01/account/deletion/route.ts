import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { cancelAccountDeletion, requestAccountDeletion } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      mutation: true,
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as { reason?: unknown };
    return jsonResponse(
      {
        data: await requestAccountDeletion(
          actor,
          typeof body.reason === "string" ? body.reason : undefined,
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      mutation: true,
      allowDeletionPending: true,
    });
    return jsonResponse({ data: await cancelAccountDeletion(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
