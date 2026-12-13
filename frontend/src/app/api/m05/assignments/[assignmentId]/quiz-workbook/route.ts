import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { m01ErrorResponse } from "@qllh/backend/m01";
import { DomainError, locales, quizTemplates, type Locale } from "@qllh/domain";
import {
  getAssignmentEditor,
  makeQuizWorkbook,
  parseQuizWorkbook,
  workbookBytes,
} from "@qllh/services";
import { jsonResponse } from "@/lib/m01-route";

type Context = { params: Promise<{ assignmentId: string }> };
const contentType =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function GET(request: Request, { params }: Context) {
  try {
    const actor = await getTeacherActor(request.headers);
    await getAssignmentEditor(actor, (await params).assignmentId);
    const search = new URL(request.url).searchParams;
    const template =
      quizTemplates.find((value) => value === search.get("template")) ??
      "mixed";
    const locale =
      locales.find((value) => value === search.get("locale")) ??
      ("vi" satisfies Locale);
    const bytes = await makeQuizWorkbook(template, locale);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="QLLH-quiz-${template}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}

async function readWorkbook(request: Request) {
  const name = request.headers.get("x-quiz-filename") ?? "";
  if (
    !/\.xlsx$/iu.test(name) ||
    request.headers.get("content-type") !== contentType ||
    !request.body
  )
    throw new DomainError("FILE_TYPE_NOT_ALLOWED", undefined, 415);
  const tooLarge = () =>
    new DomainError("FILE_TOO_LARGE", undefined, 413, {
      maxBytes: workbookBytes,
    });
  if (Number(request.headers.get("content-length")) > workbookBytes)
    throw tooLarge();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, length);
      length += value.byteLength;
      if (length > workbookBytes) {
        await reader.cancel();
        throw tooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const editor = await getAssignmentEditor(
      actor,
      (await params).assignmentId,
    );
    if (!editor.workspaceWritable)
      throw new DomainError("WORKSPACE_LOCKED", undefined, 423);
    const result = await parseQuizWorkbook(await readWorkbook(request));
    return jsonResponse({
      data: {
        ...result,
        version: editor.version,
        draftToken: editor.draftToken,
      },
    });
  } catch (error) {
    return m01ErrorResponse(error);
  }
}
