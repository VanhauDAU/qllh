import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { serveStudentJournalFile } from "@qllh/services";
import { m04FileResponse, m04ServeOptions } from "@/lib/m04-file-response";

type Context = { params: Promise<{ journalId: string; assetId: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers);
    const { journalId, assetId } = await context.params;
    const membershipId =
      new URL(request.url).searchParams.get("membershipId") ?? "";
    return m04FileResponse(
      await serveStudentJournalFile(
        actor,
        { membershipId, journalId, assetId },
        m04ServeOptions(request),
      ),
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
