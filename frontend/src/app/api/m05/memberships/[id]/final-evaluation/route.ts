import {
  readFinal,
  writeFinal,
} from "../../../../../../../../backend/services/src/m05/grading/final";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { jsonResponse, readJson } from "@/lib/m01-route";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { id } = await params;

    const data = await readFinal(actor, id);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { id } = await params;
    const body = await readJson(request);

    const data = await writeFinal(actor, id, body, false);
    return jsonResponse({ data });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
