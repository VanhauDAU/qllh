import { getM01Actor, m01ErrorResponse } from "@qllh/backend/m01";
import {
  completeSupportAttachmentUpload,
  createSupportAttachmentUpload,
  getOwnMediaAsset,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getM01Actor(request.headers);
    const assetId = new URL(request.url).searchParams.get("assetId") ?? "";
    return jsonResponse({ data: await getOwnMediaAsset(actor, assetId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { mutation: true });
    return jsonResponse(
      {
        data: await createSupportAttachmentUpload(
          actor,
          await readJson(request),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await getM01Actor(request.headers, { mutation: true });
    const body = (await readJson(request)) as { assetId?: unknown };
    return jsonResponse({
      data: await completeSupportAttachmentUpload(
        actor,
        String(body.assetId ?? ""),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
