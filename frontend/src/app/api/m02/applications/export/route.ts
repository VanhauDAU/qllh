import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { exportApplicationsCsv } from "@qllh/services";

export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const csv = await exportApplicationsCsv(actor, query);
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="don-dang-ky-${new Date().toISOString().slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
