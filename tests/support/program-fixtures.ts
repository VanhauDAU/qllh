import { randomUUID } from "node:crypto";
import type { ProgramAction, ProgramReleaseInput } from "@qllh/domain";
import {
  getLessonPlan,
  previewProgramAction,
  previewSyllabusAction,
  getClassSyllabus,
  runProgramAction,
  runSyllabusAction,
} from "@qllh/services";

/** Gọi lệnh công bố đúng như giao diện: đọc phiên bản → xem trước → xác nhận. */
export type ProgramTestActor = {
  id: string;
  role: "TEACHER";
  requestId: string;
};

export async function programItem(actor: ProgramTestActor, lessonId: string) {
  const row = await getLessonPlan(actor, lessonId);
  return {
    lessonId,
    expectedDraftVersion: row.plan.version,
    expectedPublicationVersion: row.publication.version,
    expectedLessonVersion: row.lesson.version,
  };
}

export async function preparedAction(
  actor: ProgramTestActor,
  classId: string,
  lessonIds: readonly string[],
  action: ProgramAction,
  options: { release?: ProgramReleaseInput; replacePending?: boolean } = {},
) {
  const items = [];
  for (const id of lessonIds) items.push(await programItem(actor, id));
  const body = { action, items, ...options };
  const preview = await previewProgramAction(actor, classId, body);
  return { body, preview };
}

export async function act(
  actor: ProgramTestActor,
  classId: string,
  lessonIds: string | readonly string[],
  action: ProgramAction,
  options: { release?: ProgramReleaseInput; replacePending?: boolean } = {},
) {
  const ids = typeof lessonIds === "string" ? [lessonIds] : lessonIds;
  const { body, preview } = await preparedAction(
    actor,
    classId,
    ids,
    action,
    options,
  );
  if (!preview.previewToken)
    throw Object.assign(new Error("PREVIEW_NOT_ELIGIBLE"), {
      code: "PREVIEW_NOT_ELIGIBLE",
      reasons: preview.items.flatMap((item) => item.reasons),
    });
  return runProgramAction(
    actor,
    classId,
    { ...body, previewToken: preview.previewToken },
    { idempotencyKey: randomUUID() },
  );
}

export async function actSyllabus(
  actor: ProgramTestActor,
  classId: string,
  action: "PUBLISH_NOW" | "HIDE" | "SHOW_EXISTING",
) {
  const row = await getClassSyllabus(actor, classId);
  const body = {
    action,
    expectedSyllabusVersion: row.version,
    expectedPublicationVersion: row.publication.version,
    expectedClassVersion: row.classVersion,
  };
  const preview = await previewSyllabusAction(actor, classId, body);
  if (!preview.previewToken)
    throw Object.assign(new Error("PREVIEW_NOT_ELIGIBLE"), {
      code: "PREVIEW_NOT_ELIGIBLE",
      reasons: preview.reasons,
    });
  return runSyllabusAction(
    actor,
    classId,
    { ...body, previewToken: preview.previewToken },
    { idempotencyKey: randomUUID() },
  );
}
