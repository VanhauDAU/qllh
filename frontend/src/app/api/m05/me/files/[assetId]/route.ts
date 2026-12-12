import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { serveMemberAssignmentFile } from "@qllh/services";
import { m04FileResponse, m04ServeOptions } from "@/lib/m04-file-response";

type Context = { params: Promise<{ assetId: string }> };

/**
 * Học viên mở tệp đề, tệp bài nộp của mình hoặc tệp chữa của kết quả đã trả.
 * Ngoài phạm vi → 404 (không lộ tồn tại).
 */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers);
    const { assetId } = await context.params;
    const membershipId =
      new URL(request.url).searchParams.get("membershipId") ?? "";
    return m04FileResponse(
      await serveMemberAssignmentFile(
        actor,
        { membershipId, assetId },
        m04ServeOptions(request),
      ),
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
