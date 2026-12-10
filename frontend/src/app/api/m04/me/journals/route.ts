import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { getStudentJournals } from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    return jsonResponse({
      data: await getStudentJournals(
        await getStudentActor(request.headers),
        params.get("membershipId") ?? "",
        params.get("q") ?? undefined,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
