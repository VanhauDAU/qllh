import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createPlanTemplate, listPlanTemplates } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Mẫu giáo án của workspace (Q08, tối đa 30). */
export async function GET(request: Request) {
  try {
    return jsonResponse({
      data: await listPlanTemplates(await getTeacherActor(request.headers)),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tạo mẫu: `{ name, fromLessonId }` (Lưu thành mẫu) hoặc `{ name, ...nội dung }`. */
export async function POST(request: Request) {
  try {
    return jsonResponse(
      {
        data: await createPlanTemplate(
          await getTeacherActor(request.headers, { mutation: true }),
          await readJson(request),
        ),
      },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
