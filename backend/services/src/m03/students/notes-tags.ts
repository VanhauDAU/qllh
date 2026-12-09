import type { Prisma } from "@qllh/database";
import {
  DomainError,
  M03_LIMITS,
  studentNoteInput,
  studentTagsInput,
  studentBulkInput,
} from "@qllh/domain";
import {
  assertExpectedVersion,
  writeAudit,
  writeOutbox,
} from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../../m02/shared/context";
import { toCsv } from "../../m02/admissions/common";
import { M03_EVENTS } from "../shared/events";
import { m03Error } from "../shared/errors";

async function ownedStudent(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  studentId: string,
) {
  const row = await tx.workspaceStudent.findFirst({
    where: { id: studentId, workspaceId },
    select: { id: true, code: true },
  });
  if (!row) throw m03Error("STUDENT_NOT_FOUND");
  return row;
}

export async function putStudentNote(
  actor: M02Actor,
  studentId: string,
  classId: string | null,
  raw: unknown,
) {
  const input = studentNoteInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedStudent(tx, workspaceId, studentId);
      if (classId) {
        const membership = await tx.membership.findFirst({
          where: { workspaceId, studentId, classId },
          select: { id: true },
        });
        if (!membership) throw m03Error("MEMBERSHIP_NOT_FOUND");
      }
      const existing = await tx.studentNote.findFirst({
        where: { workspaceId, studentId, classId },
      });
      if (existing && input.expectedVersion !== undefined)
        assertExpectedVersion(existing.version, input.expectedVersion);
      if (!existing && input.expectedVersion !== undefined)
        assertExpectedVersion(0, input.expectedVersion);
      let note;
      if (existing) {
        const changed = await tx.studentNote.updateMany({
          where: {
            id: existing.id,
            version: input.expectedVersion ?? existing.version,
          },
          data: {
            body: input.body,
            updatedById: actor.id,
            version: { increment: 1 },
          },
        });
        if (changed.count !== 1)
          throw new DomainError("STALE_VERSION", undefined, 409);
        note = await tx.studentNote.findUniqueOrThrow({
          where: { id: existing.id },
        });
      } else
        note = await tx.studentNote.create({
          data: {
            workspaceId,
            studentId,
            classId,
            body: input.body,
            updatedById: actor.id,
          },
        });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.studentNoteUpdated,
        targetType: "StudentNote",
        targetId: note.id,
        workspaceId,
        after: { studentId, classId, version: note.version },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.studentNoteUpdated,
        dedupeKey: `${M03_EVENTS.studentNoteUpdated}:${note.id}:${note.version}`,
        payload: { workspaceId, studentId, classId, version: note.version },
      });
      return {
        id: note.id,
        classId: note.classId,
        body: note.body,
        version: note.version,
      };
    },
  );
}

function normalizedLabels(labels: string[]) {
  const unique = new Map<string, string>();
  for (const label of labels) {
    const trimmed = label.trim().normalize("NFC");
    const key = trimmed.toLocaleLowerCase("und");
    if (trimmed.length < 1 || trimmed.length > M03_LIMITS.tagLabelMax)
      throw new DomainError("VALIDATION_ERROR", undefined, 400);
    unique.set(key, trimmed);
  }
  if (unique.size > M03_LIMITS.tagsPerStudent) throw m03Error("TAG_LIMIT");
  return unique;
}

async function setTagsInTx(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  studentId: string,
  labels: string[],
  append = false,
) {
  const student = await tx.workspaceStudent.findFirst({
    where: { id: studentId, workspaceId },
    select: { id: true },
  });
  if (!student) throw m03Error("STUDENT_NOT_FOUND");
  // Khóa hàng học viên theo hợp đồng STUDENT-034 để hai lệnh đồng thời không vượt 10.
  await tx.$queryRaw`SELECT id FROM "WorkspaceStudent" WHERE id = ${studentId} AND "workspaceId" = ${workspaceId} FOR UPDATE`;
  const existingLabels = append
    ? (
        await tx.studentTagLink.findMany({
          where: { workspaceId, studentId },
          select: { tag: { select: { label: true } } },
        })
      ).map((x) => x.tag.label)
    : [];
  const normalized = normalizedLabels([...existingLabels, ...labels]);
  const tags = [];
  for (const [key, label] of normalized) {
    const tag = await tx.studentTag.upsert({
      where: {
        workspaceId_normalizedLabel: { workspaceId, normalizedLabel: key },
      },
      create: { workspaceId, label, normalizedLabel: key },
      update: {},
    });
    tags.push(tag);
  }
  await tx.studentTagLink.deleteMany({ where: { workspaceId, studentId } });
  if (tags.length)
    await tx.studentTagLink.createMany({
      data: tags.map((tag) => ({ workspaceId, studentId, tagId: tag.id })),
    });
  return tags.map((tag) => ({ id: tag.id, label: tag.label }));
}

export async function putStudentTags(
  actor: M02Actor,
  studentId: string,
  raw: unknown,
) {
  const { labels } = studentTagsInput.parse(raw);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const tags = await setTagsInTx(tx, workspaceId, studentId, labels);
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.studentTagsChanged,
        targetType: "WorkspaceStudent",
        targetId: studentId,
        workspaceId,
        after: { tagIds: tags.map((t) => t.id) },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.studentTagsChanged,
        dedupeKey: `${M03_EVENTS.studentTagsChanged}:${studentId}:${actor.requestId}`,
        payload: { workspaceId, studentId },
      });
      return tags;
    },
  );
}

export async function bulkStudents(actor: M02Actor, raw: unknown) {
  const input = studentBulkInput.parse(raw);
  if (input.action === "EXPORT") return exportStudents(actor, input.studentIds);
  if (!input.labels) throw new DomainError("VALIDATION_ERROR", undefined, 400);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const ids = [...new Set(input.studentIds)].sort();
      const results = [];
      for (const id of ids)
        results.push({
          studentId: id,
          tags: await setTagsInTx(tx, workspaceId, id, input.labels!, true),
        });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.studentTagsChanged,
        targetType: "WorkspaceStudent",
        workspaceId,
        after: { studentIds: ids },
        requestId: actor.requestId,
      });
      await writeOutbox(tx, {
        type: M03_EVENTS.studentTagsChanged,
        dedupeKey: `${M03_EVENTS.studentTagsChanged}:bulk:${actor.requestId}`,
        payload: { workspaceId, studentIds: ids },
      });
      return { results };
    },
  );
}

export async function exportStudents(actor: M02Actor, studentIds?: string[]) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.workspaceStudent.findMany({
        where: {
          workspaceId,
          ...(studentIds ? { id: { in: studentIds } } : {}),
        },
        orderBy: { code: "asc" },
        select: {
          code: true,
          joinedAt: true,
          user: {
            select: {
              name: true,
              email: true,
              profile: { select: { chineseName: true } },
            },
          },
          memberships: {
            select: { status: true, classroom: { select: { name: true } } },
          },
          tagLinks: { select: { tag: { select: { label: true } } } },
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.studentsExported,
        targetType: "WorkspaceStudent",
        workspaceId,
        after: { count: rows.length },
        requestId: actor.requestId,
      });
      return toCsv([
        [
          "Mã HV",
          "Tên",
          "Tên Trung",
          "Email",
          "Lớp",
          "Trạng thái",
          "Nhãn",
          "Ngày vào",
        ],
        ...rows.map((r) => [
          r.code,
          r.user?.name,
          r.user?.profile?.chineseName,
          r.user?.email,
          r.memberships
            .filter((m) => m.status === "ACTIVE" || m.status === "PAUSED")
            .map((m) => m.classroom.name)
            .join("; "),
          r.memberships.map((m) => m.status).join("; "),
          r.tagLinks.map((t) => t.tag.label).join("; "),
          r.joinedAt.toISOString().slice(0, 10),
        ]),
      ]);
    },
  );
}
