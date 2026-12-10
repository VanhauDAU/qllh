import { m01ErrorResponse } from "@qllh/backend/m01";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { createFolder, listFolderTree } from "@qllh/services";
import { jsonResponse, readJson } from "@/lib/m01-route";

/** Cây thư mục của kho. */
export async function GET(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers);
    return jsonResponse({ data: await listFolderTree(actor) });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

/** Tạo thư mục. */
export async function POST(request: Request) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    return jsonResponse(
      { data: await createFolder(actor, await readJson(request)) },
      { status: 201 },
    );
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
