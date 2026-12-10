/**
 * Gắn tài liệu vào buổi (thiết kế 8.9, `DOCUMENT-041/042/043`). Buổi nháp: gắn
 * và ghi chờ (chưa có chia sẻ thì `shareId` null). Buổi đã công bố: phiên bản
 * chưa chia sẻ cho lớp cần xác nhận (`SHARES_CONFIRMATION_REQUIRED`) rồi tạo
 * chia sẻ trong cùng transaction. Gỡ chỉ đặt `removedAt`, không thu hồi chia sẻ.
 */
import { DomainError, M04_EVENTS, shareState } from "@qllh/domain";
import { z } from "zod";
import type { M02Actor } from "../../m02/shared";
import { registerLessonHook } from "../../m03/shared/lesson-hooks";
import {
  dbNow,
  ensureClassShares,
  listUnsharedVersions,
  m04Error,
  teacherTransaction,
} from "../shared";
import {
  libraryEvent,
  versionSelect,
  versionSummary,
  type Scope,
  type Tx,
  libraryIdSchema,
} from "./common";

const attachSchema = z.object({
  versionIds: z.array(libraryIdSchema).min(1).max(50),
  confirmShare: z.boolean().default(false),
});

async function loadLesson({ tx, workspaceId }: Scope, lessonId: string) {
  const lesson = await tx.lesson.findFirst({
    where: { workspaceId, id: lessonId },
    select: {
      id: true,
      code: true,
      classId: true,
      status: true,
      publishedAt: true,
      classroom: { select: { status: true } },
    },
  });
  if (!lesson) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
  return lesson;
}

const isPublished = (lesson: { status: string; publishedAt: Date | null }) =>
  (lesson.status === "SCHEDULED" || lesson.status === "COMPLETED") &&
  lesson.publishedAt !== null;

export async function listLessonDocuments(actor: M02Actor, lessonId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await loadLesson({ tx, workspaceId }, lessonId);
      const now = await dbNow(tx);
      const rows = await tx.lessonDocument.findMany({
        where: { workspaceId, lessonId: lesson.id, removedAt: null },
        orderBy: [{ position: "asc" }, { attachedAt: "asc" }],
        include: {
          share: true,
          docVersion: {
            select: {
              ...versionSelect,
              document: {
                select: { id: true, code: true, name: true, kind: true },
              },
            },
          },
        },
      });
      return {
        lessonId: lesson.id,
        published: isPublished(lesson),
        items: rows.map((row) => ({
          id: row.id,
          documentId: row.docVersion.document.id,
          documentCode: row.docVersion.document.code,
          documentName: row.share?.title ?? row.docVersion.document.name,
          kind: row.docVersion.document.kind,
          version: versionSummary(row.docVersion),
          shareId: row.shareId,
          shareState: row.share ? shareState(row.share, now) : null,
          pending: row.shareId === null,
          attachedAt: row.attachedAt,
        })),
      };
    },
  );
}

export async function attachLessonDocuments(
  actor: M02Actor,
  lessonId: string,
  rawInput: unknown,
) {
  const input = attachSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const scope = { tx, workspaceId };
      const lesson = await loadLesson(scope, lessonId);
      if (lesson.status === "CANCELLED")
        throw m04Error("SHARE_NOT_ALLOWED", { reason: "LESSON_CANCELLED" });
      const versionIds = [...new Set(input.versionIds)];
      const versions = await tx.documentVersion.findMany({
        where: {
          workspaceId,
          id: { in: versionIds },
          trashedAt: null,
          document: { trashedAt: null, purgedAt: null },
        },
        select: versionSelect,
      });
      const ready = versions.filter(
        (row) => versionSummary(row).state === "READY",
      );
      if (ready.length !== versionIds.length)
        throw m04Error("OBJECT_NOT_READY", {
          versionIds: versionIds.filter(
            (id) => !ready.some((row) => row.id === id),
          ),
        });
      let shareOf = new Map<string, string>();
      if (isPublished(lesson)) {
        const unshared = await listUnsharedVersions(
          scope,
          lesson.classId,
          versionIds,
        );
        if (unshared.length) {
          if (!input.confirmShare)
            throw m04Error("SHARES_CONFIRMATION_REQUIRED", {
              versionIds: unshared,
            });
          if (lesson.classroom.status !== "ACTIVE")
            throw m04Error("SHARE_NOT_ALLOWED", { reason: "CLASS_NOT_ACTIVE" });
        }
        shareOf = await ensureClassShares(scope, {
          classId: lesson.classId,
          versionIds,
          actorId: actor.id,
          requestId: actor.requestId,
          actionId: `lesson:${lesson.id}:${actor.requestId}`,
        });
      } else {
        const live = await tx.documentShare.findMany({
          where: {
            workspaceId,
            classId: lesson.classId,
            versionId: { in: versionIds },
            revokedAt: null,
          },
          select: { id: true, versionId: true },
        });
        shareOf = new Map(live.map((row) => [row.versionId, row.id]));
      }
      const existing = await tx.lessonDocument.findMany({
        where: { workspaceId, lessonId: lesson.id, removedAt: null },
        select: { versionId: true, position: true },
      });
      const attachedIds = new Set(existing.map((row) => row.versionId));
      let position = existing.reduce(
        (max, row) => Math.max(max, row.position),
        -1,
      );
      const attached: string[] = [];
      for (const versionId of versionIds) {
        if (attachedIds.has(versionId)) continue;
        position += 1;
        const row = await tx.lessonDocument.create({
          data: {
            workspaceId,
            lessonId: lesson.id,
            versionId,
            shareId: shareOf.get(versionId) ?? null,
            position,
            attachedById: actor.id,
          },
        });
        attached.push(row.id);
      }
      if (attached.length)
        await libraryEvent(tx, {
          actor,
          workspaceId,
          event: M04_EVENTS.lessonDocumentAttached,
          targetType: "Lesson",
          targetId: lesson.id,
          payload: { classId: lesson.classId, lessonDocumentIds: attached },
        });
      return { attached: attached.length, pending: !isPublished(lesson) };
    },
  );
}

export async function detachLessonDocument(
  actor: M02Actor,
  lessonId: string,
  lessonDocumentId: string,
) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await loadLesson({ tx, workspaceId }, lessonId);
      const row = await tx.lessonDocument.findFirst({
        where: { workspaceId, id: lessonDocumentId, lessonId: lesson.id },
      });
      if (!row) throw m04Error("DOCUMENT_NOT_FOUND");
      if (row.removedAt) return { id: row.id };
      await tx.lessonDocument.update({
        where: { id: row.id },
        data: { removedAt: await dbNow(tx), removedById: actor.id },
      });
      await libraryEvent(tx, {
        actor,
        workspaceId,
        event: M04_EVENTS.lessonDocumentRemoved,
        targetType: "Lesson",
        targetId: lesson.id,
        payload: { classId: lesson.classId, lessonDocumentId: row.id },
      });
      return { id: row.id };
    },
  );
}

/**
 * Buổi nháp vừa công bố: tài liệu gắn chờ được chia sẻ cho lớp (lớp ACTIVE,
 * phiên bản còn dùng được); mục không đủ điều kiện giữ trạng thái chờ.
 */
async function sharePendingAttachments(
  tx: Tx,
  workspaceId: string,
  lessonIds: readonly string[],
  actorId: string,
  requestId: string,
) {
  const pending = await tx.lessonDocument.findMany({
    where: {
      workspaceId,
      lessonId: { in: [...lessonIds] },
      removedAt: null,
      shareId: null,
    },
    select: {
      id: true,
      versionId: true,
      docVersion: { select: versionSelect },
      lesson: {
        select: {
          id: true,
          classId: true,
          classroom: { select: { status: true } },
        },
      },
    },
  });
  const byClass = new Map<string, typeof pending>();
  for (const row of pending) {
    if (row.lesson.classroom.status !== "ACTIVE") continue;
    if (versionSummary(row.docVersion).state !== "READY") continue;
    byClass.set(row.lesson.classId, [
      ...(byClass.get(row.lesson.classId) ?? []),
      row,
    ]);
  }
  for (const [classId, rows] of byClass) {
    const shares = await ensureClassShares(
      { tx, workspaceId },
      {
        classId,
        versionIds: rows.map((row) => row.versionId),
        actorId,
        requestId,
        actionId: `lessons-published:${requestId}`,
      },
    );
    for (const row of rows) {
      const shareId = shares.get(row.versionId);
      if (shareId)
        await tx.lessonDocument.update({
          where: { id: row.id },
          data: { shareId },
        });
    }
  }
}

registerLessonHook({
  key: "m04.library",
  async onChange(context, change) {
    if (change.kind !== "published" || !context.actorId) return;
    await sharePendingAttachments(
      context.tx,
      context.workspaceId,
      change.lessonIds,
      context.actorId,
      context.requestId,
    );
  },
});
