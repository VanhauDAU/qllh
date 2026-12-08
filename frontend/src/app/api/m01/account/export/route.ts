import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import { exportOwnData } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { freshMinutes: 10 });
    return jsonResponse(
      { data: await exportOwnData(actor) },
      {
        headers: {
          "content-disposition": `attachment; filename="qllh-account-${actor.id}.json"`,
        },
      },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
