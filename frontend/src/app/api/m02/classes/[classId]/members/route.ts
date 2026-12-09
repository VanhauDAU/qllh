import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { addStudentsToClass, listAddableStudents } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Học viên có sẵn của workspace chưa ở trong lớp (để chọn thêm). */
export async function GET(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/members">,
) {
  try {
    const actor = await getTeacherActor(request.headers);
    const { classId } = await context.params;
    return jsonResponse({ data: await listAddableStudents(actor, classId) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Thêm thẳng học viên có sẵn vào lớp (không cần học viên nhận lời). */
export async function POST(
  request: Request,
  context: RouteContext<"/api/m02/classes/[classId]/members">,
) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const { classId } = await context.params;
    const body = await readJson(request);
    return jsonResponse(
      { data: await addStudentsToClass(actor, classId, body) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
