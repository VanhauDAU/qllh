import { m01ErrorResponse } from "@qllh/backend/m01";
import { getAdminActor } from "@qllh/backend/portals/admin";
import { provisionTeacher, searchTeachers } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

export async function POST(request: Request) {
  try {
    const actor = await getAdminActor(request.headers, {
      freshMinutes: 10,
    });
    return jsonResponse(
      { data: await provisionTeacher(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    const actor = await getAdminActor(request.headers);
    const url = new URL(request.url);
    return jsonResponse({
      data: await searchTeachers(actor, {
        query: url.searchParams.get("q") ?? undefined,
        status: url.searchParams.get("status") ?? undefined,
        source: url.searchParams.get("source") ?? undefined,
        createdFrom: url.searchParams.get("from") ?? undefined,
        createdTo: url.searchParams.get("to") ?? undefined,
        sort: url.searchParams.get("sort") ?? undefined,
        page: Number(url.searchParams.get("page") ?? 1),
        pageSize: Number(url.searchParams.get("pageSize") ?? 20),
      }),
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
