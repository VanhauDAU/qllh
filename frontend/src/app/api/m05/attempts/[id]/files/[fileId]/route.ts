import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { readTeacherSubmissionFile } from "../../../../../../../../../backend/services/src/m05/submissions/teacher";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; fileId: string }> },
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { id, fileId } = await params;
    const assetId = await readTeacherSubmissionFile(actor, id, fileId);
    const url = new URL(request.url);
    return new Response(null, {
      status: 307,
      headers: {
        Location: `/api/m04/files/${encodeURIComponent(assetId)}${url.search}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
