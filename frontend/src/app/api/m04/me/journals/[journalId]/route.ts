import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getStudentJournal } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ journalId: string }> };
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getStudentJournal(
        await getStudentActor(request.headers),
        new URL(request.url).searchParams.get("membershipId") ?? "",
        (await context.params).journalId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
