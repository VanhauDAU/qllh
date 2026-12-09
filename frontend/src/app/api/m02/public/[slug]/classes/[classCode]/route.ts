import { m01ErrorResponse } from "@qllh/backend/m01";
import { requestId, requestIp } from "@qllh/backend/m02";
import { getPublicClass, submitPublicApplication } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = RouteContext<"/api/m02/public/[slug]/classes/[classCode]">;

export async function GET(request: Request, context: Context) {
  try {
    const { slug, classCode } = await context.params;
    return jsonResponse({
      data: await getPublicClass(slug, classCode, requestId(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const { slug, classCode } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      {
        data: await submitPublicApplication(slug, classCode, body, {
          ip: requestIp(request.headers),
          requestId: requestId(request.headers),
        }),
      },
      { status: 202 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
