import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { listMyApplications, submitStudentApplication } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const actor = await getStudentActor(request.headers);
    return jsonResponse({ data: await listMyApplications(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Học viên đã đăng nhập gửi đơn: không cần xác minh email. */
export async function POST(request: Request) {
  try {
    const actor = await getStudentActor(request.headers, { mutation: true });
    const body = (await readJson(request)) as Record<string, unknown>;
    return jsonResponse(
      {
        data: await submitStudentApplication(
          actor,
          String(body.slug ?? ""),
          String(body.classCode ?? ""),
          body,
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
