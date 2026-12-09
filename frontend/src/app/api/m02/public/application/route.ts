import { m01ErrorResponse } from "@qllh/backend/m01";
import { applicantSessionFrom, requestId } from "@qllh/backend/m02";
import {
  getCurrentApplication,
  updateCurrentApplication,
  withdrawCurrentApplication,
} from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const session = applicantSessionFrom(request.headers);
    return jsonResponse({
      data: await getCurrentApplication(session, requestId(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = applicantSessionFrom(request.headers);
    const body = await readJson(request);
    return jsonResponse({
      data: await updateCurrentApplication(
        session,
        body,
        requestId(request.headers),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Rút đơn (PENDING/WAITLISTED). */
export async function DELETE(request: Request) {
  try {
    const session = applicantSessionFrom(request.headers);
    await readJson(request);
    return jsonResponse({
      data: await withdrawCurrentApplication(
        session,
        requestId(request.headers),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
