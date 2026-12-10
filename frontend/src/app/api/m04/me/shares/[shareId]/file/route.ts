import { m01ErrorResponse } from "@qllh/backend/m01";
import { getStudentActor } from "@qllh/backend/m02";
import { serveMyShareFile } from "@qllh/services";
import { m04FileResponse, m04ServeOptions } from "@/lib/m04-file-response";

type Context = { params: Promise<{ shareId: string }> };

/**
 * Học viên mở/tải tệp qua chia sẻ đọc được; quyền tải theo chia sẻ. Ngoài
 * phạm vi → 404 (không lộ tồn tại).
 */
export async function GET(request: Request, context: Context) {
  try {
    const actor = await getStudentActor(request.headers);
    const { shareId } = await context.params;
    const membershipId =
      new URL(request.url).searchParams.get("membershipId") ?? "";
    return m04FileResponse(
      await serveMyShareFile(
        actor,
        { membershipId, shareId },
        m04ServeOptions(request),
      ),
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
