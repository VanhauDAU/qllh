import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createAssignment, listAssignments } from "@qllh/services";
import { idempotencyKey, jsonResponse, readJson } from "@/lib/m01-route";

/** Danh sách bài tập (lọc theo lớp, buổi, giai đoạn, loại, hạn, từ khóa). */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({
      data: await listAssignments(
        actor,
        Object.fromEntries(new URL(request.url).searchParams),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tạo bài nháp trống cho một lớp. */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse(
      {
        data: await createAssignment(actor, await readJson(request), {
          idempotencyKey: idempotencyKey(request),
        }),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
