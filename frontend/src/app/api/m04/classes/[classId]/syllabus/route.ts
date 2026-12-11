import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { getClassSyllabus, saveClassSyllabus } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

type Context = { params: Promise<{ classId: string }> };
/** Tổng quan chương trình của lớp (mục "Tổng quát"). */
export async function GET(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await getClassSyllabus(
        await getTeacherActor(request.headers),
        (await context.params).classId,
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tự lưu tổng quan lớp (`expectedVersion`). */
export async function PUT(request: Request, context: Context) {
  try {
    return jsonResponse({
      data: await saveClassSyllabus(
        await getTeacherActor(request.headers, { mutation: true }),
        (await context.params).classId,
        await readJson(request),
      ),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
