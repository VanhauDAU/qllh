/**
 * Phiên bản (thiết kế 8.8, `DOCUMENT-026–030`). Phiên bản tệp mới đi qua tải
 * lên (`context.documentId`, xem file-hooks.ts); ở đây: liên kết mới, ghi chú
 * thay đổi, đặt phiên bản cũ làm hiện tại, bỏ phiên bản.
 */
import {
  detectExternalProvider,
  externalUrlSchema,
  M04_EVENTS,
  M04_LIMITS,
} from "@qllh/domain";
import { z } from "zod";
import type { M02Actor } from "../../m02/shared";
import { dbNow, m04Error, teacherTransaction } from "../shared";
import { serveTeacherObject, type ServeMode } from "../storage/serve";
import {
  markObjectsForPurge,
  purgeMarkedObjects,
  trashObjects,
} from "../storage/lifecycle";
import {
  assertLibraryVersion,
  libraryEvent,
  loadDocument,
  lockLibrary,
  versionSelect,
  versionState,
  type Scope,
} from "./common";
import { protectedVersionIds, versionUsage } from "./usage";

const changeNote = z
  .string()
  .trim()
  .max(M04_LIMITS.versionChangeNoteMax)
  .nullable()
  .optional();
const linkVersionSchema = z.object({ url: externalUrlSchema, changeNote });
const noteSchema = z.object({ changeNote });
const makeCurrentSchema = z.object({
  expectedVersion: z.number().int().min(0),
});

async function loadVersion(
  { tx, workspaceId }: Scope,
  documentId: string,
  versionId: string,
) {
  const version = await tx.documentVersion.findFirst({
    where: { workspaceId, id: versionId, documentId },
    select: versionSelect,
  });
  if (!version) throw m04Error("VERSION_NOT_FOUND");
  return version;
}

/** Đổi URL = phiên bản mới (`DOCUMENT-030`), thành hiện tại ngay. */
export async function addLinkVersion(
  actor: M02Actor,
  documentId: string,
  rawInput: unknown,
) {
  const input = linkVersionSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const document = await loadDocument({ tx, workspaceId }, documentId, {
        trashed: false,
      });
      if (document.kind !== "LINK")
        throw m04Error("EXTERNAL_URL_INVALID", { reason: "FILE_DOCUMENT" });
      const last = await tx.documentVersion.aggregate({
        where: { workspaceId, documentId: document.id },
        _max: { number: true },
      });
      const version = await tx.documentVersion.create({
        data: {
          workspaceId,
          documentId: document.id,
          number: (last._max.number ?? 0) + 1,
          externalUrl: input.url,
          externalProvider: detectExternalProvider(input.url).provider,
          changeNote: input.changeNote || null,
          createdById: actor.id,
        },
      });
      await tx.document.update({
        where: { id: document.id },
        data: { currentVersionId: version.id, version: { increment: 1 } },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.versionCreated,
        targetType: "DocumentVersion",
        targetId: version.id,
        payload: { documentId: document.id, number: version.number },
      });
      return { id: version.id, number: version.number };
    },
  );
}

export async function updateVersionNote(
  actor: M02Actor,
  documentId: string,
  versionId: string,
  rawInput: unknown,
) {
  const input = noteSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await loadDocument({ tx, workspaceId }, documentId);
      const version = await loadVersion(
        { tx, workspaceId },
        documentId,
        versionId,
      );
      await tx.documentVersion.update({
        where: { id: version.id },
        data: { changeNote: input.changeNote || null },
      });
      return { id: version.id };
    },
  );
}

/** Chỉ đổi con trỏ (`DOCUMENT-028`); chia sẻ đang có giữ phiên bản của nó. */
export async function makeVersionCurrent(
  actor: M02Actor,
  documentId: string,
  versionId: string,
  rawInput: unknown,
) {
  const input = makeCurrentSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const document = await loadDocument(scope, documentId, {
        trashed: false,
      });
      assertLibraryVersion(document.version, input.expectedVersion);
      const version = await loadVersion(scope, documentId, versionId);
      if (versionState({ ...version, asset: version.asset }) !== "READY")
        throw m04Error("OBJECT_NOT_READY", { versionIds: [version.id] });
      const updated = await tx.document.update({
        where: { id: document.id },
        data: { currentVersionId: version.id, version: { increment: 1 } },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.versionMadeCurrent,
        targetType: "DocumentVersion",
        targetId: version.id,
        payload: { documentId: document.id },
        before: { currentVersionId: document.currentVersionId },
        dedupe: String(updated.version),
      });
      return { id: document.id, version: updated.version };
    },
  );
}

/**
 * Bỏ phiên bản: không phải hiện tại và không còn tham chiếu (chia sẻ chưa thu
 * hồi, buổi, đề bài tập) → `VERSION_IN_USE`. Tệp được xóa vật lý trừ khi phiên bản
 * từng được đăng/giữ lúc kết thúc lớp (STORAGE-044).
 */
export async function removeVersion(
  actor: M02Actor,
  documentId: string,
  versionId: string,
) {
  const result = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      // Cùng khóa với công bố bài tập: không bỏ tệp đúng lúc đề đang lên lớp.
      await lockLibrary(tx, workspaceId);
      const document = await loadDocument(scope, documentId, {
        trashed: false,
      });
      const version = await loadVersion(scope, documentId, versionId);
      if (version.trashedAt) return { workspaceId, id: version.id };
      if (document.currentVersionId === version.id)
        throw m04Error("VERSION_IN_USE", { reason: "CURRENT" });
      if (versionState({ ...version, asset: version.asset }) === "PROCESSING")
        throw m04Error("VERSION_IN_USE", { reason: "PROCESSING" });
      const usage = await versionUsage(scope, [version.id]);
      if (
        usage.shares.length ||
        usage.lessons.length ||
        usage.assignments.length
      )
        throw m04Error("VERSION_IN_USE", {
          shares: usage.shares.map((row) => row.className),
          lessons: usage.lessons.map((row) => row.lessonCode),
          assignments: usage.assignments.map((row) => row.code),
        });
      const now = await dbNow(tx);
      await tx.documentVersion.update({
        where: { id: version.id },
        data: { trashedAt: now },
      });
      if (version.assetId) {
        const keep = await protectedVersionIds(scope, [version.id]);
        await trashObjects(tx, workspaceId, [version.assetId]);
        if (!keep.size)
          await markObjectsForPurge(tx, workspaceId, [version.assetId]);
      }
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.versionTrashed,
        targetType: "DocumentVersion",
        targetId: version.id,
        payload: { documentId: document.id },
      });
      return { workspaceId, id: version.id };
    },
  );
  await purgeMarkedObjects(result.workspaceId, actor.requestId).catch(
    () => undefined,
  );
  return { id: result.id };
}

/** Giáo viên xem/tải tệp của một phiên bản (`GET /api/m04/versions/{id}/file`). */
export async function serveTeacherVersion(
  actor: M02Actor,
  versionId: string,
  options: { mode: ServeMode; range: string | null },
) {
  const assetId = await teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const version = await tx.documentVersion.findFirst({
        where: { workspaceId, id: versionId, document: { purgedAt: null } },
        select: { assetId: true },
      });
      if (!version?.assetId) throw m04Error("FILE_NOT_FOUND", undefined, 404);
      return version.assetId;
    },
  );
  return serveTeacherObject(actor, assetId, options);
}
