import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import {
  createSystemAnnouncement,
  expireSystemAnnouncement,
  listActiveAnnouncements,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers);
    return jsonResponse({ data: await listActiveAnnouncements(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, {
      admin: true,
      requireAdminTwoFactor: true,
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse(
      {
        data: await createSystemAnnouncement(actor, {
          audience: String(body.audience ?? "ALL") as
            "ALL" | "ADMIN" | "TEACHER" | "STUDENT",
          content: (body.content ?? {}) as Record<string, string>,
          startsAt: new Date(String(body.startsAt ?? "")),
          expiresAt: new Date(String(body.expiresAt ?? "")),
        }),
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
      admin: true,
      requireAdminTwoFactor: true,
      freshMinutes: 10,
    });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse({
      data: await expireSystemAnnouncement(actor, String(body.id ?? "")),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
