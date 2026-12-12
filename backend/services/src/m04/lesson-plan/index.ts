/**
 * Chương trình lớp (ADR 0013 đợt 3; thiết kế m04-nhan-xet-chuong-trinh-thiet-ke.md
 * mục 4, Q06–Q09): giáo án theo buổi, mẫu giáo án theo workspace, tổng quan lớp.
 *
 * Luồng chuẩn: soạn giáo án chỉ ở tab Chương trình — mọi lối vào khác (popup
 * buổi, thẻ Giáo án ở tab Nhận xét) chỉ dẫn tới. Giáo viên đọc/ghi qua
 * `teacherTransaction` (RLS theo workspace). Mọi thứ ở đây là BẢN SOẠN (ADR
 * 0015): lưu, sao chép hay dùng mẫu không đổi gì ở phía học viên; công bố và
 * phần đọc của học viên ở `../program-publication`.
 *
 * Ghi: tự lưu bằng `expectedVersion` (0 khi chưa có dòng); lệch → `*_STALE`.
 * Ghi giáo án khóa hàng Lesson, ghi tổng quan khóa hàng Classroom — cùng khóa
 * với lệnh công bố, nên bản được chốt luôn đúng phiên bản giáo viên đã xem.
 * Lớp đã kết thúc/lưu trữ hoặc buổi đã hủy → `LESSON_PLAN_LOCKED` (chỉ đọc).
 */
import type { Prisma } from "@qllh/database";
import {
  classAllows,
  classPublishes,
  classSyllabusSaveSchema,
  DomainError,
  emptyLessonPlan,
  lessonPlanApplyTemplateSchema,
  lessonPlanCopySchema,
  lessonPlanIsEmpty,
  lessonPlanMinutes,
  lessonPlanSaveSchema,
  lessonPlanStepsSchema,
  lessonPlanWritable,
  lessonPublishBlock,
  normalizePublicText,
  lessonPlanTemplateCreateSchema,
  lessonPlanTemplateUpdateSchema,
  LESSON_PLAN_LIMITS,
  M04_EVENTS,
  type LessonPlanContent,
  type LessonPlanStep,
} from "@qllh/domain";
import { z } from "zod";
import { writeAudit } from "../../m01/shared";
import type { M02Actor } from "../../m02/shared";
import { lockClass, lockLessons } from "../../m03/schedule/common";
import { syllabusContentHash } from "../program-publication/content";
import { readProgramPolicy } from "../program-publication/policy";
import {
  classProgramRows,
  lessonPublicationDetail,
} from "../program-publication/summary";
import { m04Error, signalSync, teacherTransaction } from "../shared";

type Tx = Prisma.TransactionClient;
const idSchema = z.string().min(1).max(40);

/**
 * Lớp còn soạn được chương trình: nháp (chuẩn bị trước) hoặc đang mở —
 * quy tắc chung ở `@qllh/domain` (`class-access-rules.ts`).
 */
const classWritable = (status: string) => classAllows("program", status);

// ---------------------------------------------------------------------------
// Chuyển đổi
// ---------------------------------------------------------------------------

/** Bước đọc từ JSON đã lưu; dữ liệu hỏng thì bỏ (không làm hỏng cả trang). */
export function readPlanSteps(value: unknown): LessonPlanStep[] {
  const parsed = lessonPlanStepsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

type PlanColumns = {
  title: string;
  objectives: string;
  steps: Prisma.JsonValue;
  content: string;
  preparation: string;
  studentNotes: string;
  teacherNote: string;
};

function contentOf(row: PlanColumns | null | undefined): LessonPlanContent {
  if (!row) return emptyLessonPlan();
  return {
    title: row.title,
    objectives: row.objectives,
    steps: readPlanSteps(row.steps),
    content: row.content,
    preparation: row.preparation,
    studentNotes: row.studentNotes,
    teacherNote: row.teacherNote,
  };
}

/** Dữ liệu ghi: bỏ bước trống hoàn toàn, cắt khoảng trắng tên bước. */
function columnsOf(content: LessonPlanContent) {
  return {
    title: content.title,
    objectives: content.objectives,
    steps: content.steps
      .map((step) => ({ ...step, title: step.title.trim() }))
      .filter(
        (step) => step.title || step.note.trim() || step.minutes,
      ) as Prisma.InputJsonValue,
    content: content.content,
    preparation: content.preparation,
    studentNotes: content.studentNotes,
    teacherNote: content.teacherNote,
  };
}

/** Tóm tắt cho danh sách buổi (cột trái); chưa soạn chữ nào → null. */
function planSummary(row: {
  planTitle: string | null;
  steps: unknown;
  hasText: boolean;
  planUpdatedAt: Date | null;
}) {
  const steps = readPlanSteps(row.steps ?? []);
  if (
    !row.hasText &&
    steps.every((step) => !step.title.trim() && !step.note.trim())
  )
    return null;
  return {
    title: row.planTitle ?? "",
    stepCount: steps.length,
    minutes: lessonPlanMinutes(steps),
    updatedAt: row.planUpdatedAt,
  };
}

// ---------------------------------------------------------------------------
// Tra cứu
// ---------------------------------------------------------------------------

async function classFor(tx: Tx, workspaceId: string, classId: string) {
  const klass = await tx.classroom.findFirst({
    where: { id: idSchema.parse(classId), workspaceId },
    select: {
      id: true,
      code: true,
      name: true,
      status: true,
      timezone: true,
      version: true,
    },
  });
  if (!klass) throw new DomainError("CLASS_NOT_FOUND", undefined, 404);
  return klass;
}

const lessonSelect = {
  id: true,
  code: true,
  title: true,
  kind: true,
  status: true,
  classId: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  publishedAt: true,
  version: true,
  classroom: { select: { name: true, code: true, status: true } },
} satisfies Prisma.LessonSelect;

async function lessonFor(tx: Tx, workspaceId: string, lessonId: string) {
  const lesson = await tx.lesson.findFirst({
    where: { id: idSchema.parse(lessonId), workspaceId },
    select: lessonSelect,
  });
  if (!lesson) throw new DomainError("LESSON_NOT_FOUND", undefined, 404);
  return lesson;
}
type LessonFacts = Awaited<ReturnType<typeof lessonFor>>;

function lessonWritable(lesson: LessonFacts) {
  return lessonPlanWritable(lesson.classroom.status, lesson.status);
}

function assertLessonWritable(lesson: LessonFacts) {
  if (!lessonWritable(lesson))
    throw m04Error("LESSON_PLAN_LOCKED", {
      classStatus: lesson.classroom.status,
      lessonStatus: lesson.status,
    });
}

function planDto(
  row: (PlanColumns & { version: number; updatedAt: Date }) | null,
) {
  return {
    ...contentOf(row),
    version: row?.version ?? 0,
    updatedAt: row?.updatedAt ?? null,
  };
}

// ---------------------------------------------------------------------------
// Ghi giáo án (dùng chung: tự lưu, sao chép, dùng mẫu)
// ---------------------------------------------------------------------------

async function writePlan(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
  found: LessonFacts,
  expectedVersion: number,
  content: LessonPlanContent,
) {
  // Khóa rồi đọc lại: buổi có thể vừa bị hủy hoặc đang được công bố.
  await lockLessons(tx, workspaceId, [found.id]);
  const lesson = await lessonFor(tx, workspaceId, found.id);
  assertLessonWritable(lesson);
  const row = await writePlanRow(
    tx,
    actor,
    workspaceId,
    lesson,
    expectedVersion,
    content,
  );
  // Chỉ báo tab/thiết bị khác của giáo viên; học viên không biết có bản soạn.
  await signalSync(tx, "program_draft_changed", lesson.classId, [actor.id]);
  return row;
}

async function writePlanRow(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
  lesson: LessonFacts,
  expectedVersion: number,
  content: LessonPlanContent,
) {
  const data = columnsOf(content);
  const existing = await tx.lessonPlan.findFirst({
    where: { workspaceId, lessonId: lesson.id },
    select: { version: true },
  });
  if (!existing) {
    if (expectedVersion !== 0)
      throw m04Error("LESSON_PLAN_STALE", { current: 0 }, 409);
    try {
      return await tx.lessonPlan.create({
        data: {
          workspaceId,
          lessonId: lesson.id,
          createdById: actor.id,
          updatedById: actor.id,
          version: 1,
          ...data,
        },
      });
    } catch {
      // Hai lệnh cùng tạo dòng đầu tiên: lệnh sau thua khóa chính.
      throw m04Error("LESSON_PLAN_STALE", undefined, 409);
    }
  }
  const updated = await tx.lessonPlan.updateMany({
    where: { workspaceId, lessonId: lesson.id, version: expectedVersion },
    data: { ...data, updatedById: actor.id, version: { increment: 1 } },
  });
  if (!updated.count)
    throw m04Error("LESSON_PLAN_STALE", { current: existing.version }, 409);
  return tx.lessonPlan.findUniqueOrThrow({ where: { lessonId: lesson.id } });
}

// ---------------------------------------------------------------------------
// Giáo viên: đọc
// ---------------------------------------------------------------------------

/** Tab Chương trình: tổng quan lớp + danh sách buổi kèm tóm tắt giáo án. */
export async function getProgram(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const klass = await classFor(tx, workspaceId, classId);
      const [
        syllabus,
        publication,
        policy,
        lessons,
        rows,
        documents,
        templates,
      ] = await Promise.all([
        tx.classSyllabus.findFirst({
          where: { workspaceId, classId: klass.id },
          select: { overview: true, updatedAt: true },
        }),
        tx.classSyllabusPublication.findFirst({
          where: { workspaceId, classId: klass.id },
          include: { currentRevision: { select: { contentHash: true } } },
        }),
        readProgramPolicy(tx, workspaceId, klass.id),
        tx.lesson.findMany({
          where: { workspaceId, classId: klass.id },
          select: lessonSelect,
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        }),
        classProgramRows(tx, workspaceId, klass.id),
        tx.lessonDocument.groupBy({
          by: ["lessonId"],
          where: {
            workspaceId,
            removedAt: null,
            lesson: { classId: klass.id },
          },
          _count: { _all: true },
        }),
        tx.lessonPlanTemplate.count({ where: { workspaceId } }),
      ]);
      const docsBy = new Map(
        documents.map((row) => [row.lessonId, row._count._all]),
      );
      return {
        class: {
          id: klass.id,
          code: klass.code,
          name: klass.name,
          status: klass.status,
          timezone: klass.timezone,
          writable: classWritable(klass.status),
          publishable: classPublishes(klass.status),
        },
        policy,
        syllabus: {
          hasDraft: normalizePublicText(syllabus?.overview ?? "") !== "",
          updatedAt: syllabus?.updatedAt ?? null,
          visibility: publication?.visibility ?? "NEVER",
          publishedAt: publication?.publishedAt ?? null,
          hasUnpublishedChanges:
            publication?.currentRevision != null &&
            publication.currentRevision.contentHash !==
              syllabusContentHash(syllabus?.overview ?? ""),
        },
        lessons: lessons.map((lesson) => {
          const row = rows.get(lesson.id)!;
          return {
            id: lesson.id,
            code: lesson.code,
            title: lesson.title,
            kind: lesson.kind,
            status: lesson.status,
            startsAt: lesson.startsAt,
            endsAt: lesson.endsAt,
            timezone: lesson.timezone,
            documentCount: docsBy.get(lesson.id) ?? 0,
            publishedAt: lesson.publishedAt,
            version: lesson.version,
            planVersion: row.planVersion ?? 0,
            plan: planSummary(row),
            /** Có ít nhất một trường dành cho học viên. */
            hasPublicText: row.hasPublicText,
            publication: row.publication,
          };
        }),
        templates: { count: templates, max: LESSON_PLAN_LIMITS.templatesMax },
      };
    },
  );
}

/** Giáo án đầy đủ của một buổi (kể cả ghi chú riêng). */
export async function getLessonPlan(actor: M02Actor, lessonId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      const row = await tx.lessonPlan.findFirst({
        where: { workspaceId, lessonId: lesson.id },
      });
      return {
        lesson: {
          id: lesson.id,
          code: lesson.code,
          title: lesson.title,
          kind: lesson.kind,
          status: lesson.status,
          classId: lesson.classId,
          className: lesson.classroom.name,
          classCode: lesson.classroom.code,
          startsAt: lesson.startsAt,
          endsAt: lesson.endsAt,
          timezone: lesson.timezone,
          publishedAt: lesson.publishedAt,
          version: lesson.version,
        },
        writable: lessonWritable(lesson),
        publishBlock: lessonPublishBlock(lesson.classroom.status, lesson),
        plan: planDto(row),
        publication: await lessonPublicationDetail(
          tx,
          workspaceId,
          lesson.id,
          contentOf(row),
        ),
      };
    },
  );
}

/**
 * Tóm tắt giáo án cho thẻ "Giáo án" ở tab Nhận xét (đọc trong transaction của
 * board nhận xét). Không có giáo án hoặc giáo án trống → null.
 */
export async function lessonPlanBrief(
  tx: Tx,
  workspaceId: string,
  lessonId: string,
) {
  const row = await tx.lessonPlan.findFirst({
    where: { workspaceId, lessonId },
  });
  const content = contentOf(row);
  if (!row || lessonPlanIsEmpty(content)) return null;
  return {
    title: content.title,
    objectives: content.objectives,
    steps: content.steps.map((step) => ({
      title: step.title,
      minutes: step.minutes,
    })),
    minutes: lessonPlanMinutes(content.steps),
    content: content.content,
  };
}

// ---------------------------------------------------------------------------
// Giáo viên: ghi giáo án
// ---------------------------------------------------------------------------

/** Tự lưu giáo án của một buổi (`expectedVersion`, 0 khi chưa có). */
export async function saveLessonPlan(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const parsed = lessonPlanSaveSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const { expectedVersion, ...content } = parsed.data;
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      assertLessonWritable(lesson);
      const row = await writePlan(
        tx,
        actor,
        workspaceId,
        lesson,
        expectedVersion,
        content,
      );
      return { version: row.version, updatedAt: row.updatedAt };
    },
  );
}

/** Sao chép giáo án của buổi khác (cùng workspace) — ghi đè giáo án hiện tại. */
export async function copyLessonPlan(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const parsed = lessonPlanCopySchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const input = parsed.data;
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      assertLessonWritable(lesson);
      if (input.fromLessonId === lesson.id)
        throw m04Error("LESSON_PLAN_SOURCE_EMPTY");
      const source = await lessonFor(tx, workspaceId, input.fromLessonId);
      const sourceRow = await tx.lessonPlan.findFirst({
        where: { workspaceId, lessonId: source.id },
      });
      const content = contentOf(sourceRow);
      if (!sourceRow || lessonPlanIsEmpty(content))
        throw m04Error("LESSON_PLAN_SOURCE_EMPTY");
      const row = await writePlan(
        tx,
        actor,
        workspaceId,
        lesson,
        input.expectedVersion,
        content,
      );
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.lessonPlanCopied,
        targetType: "Lesson",
        targetId: lesson.id,
        workspaceId,
        after: { fromLessonId: source.id },
        requestId: actor.requestId,
      });
      return planDto(row);
    },
  );
}

/** Dùng mẫu cho một buổi — ghi đè giáo án hiện tại bằng nội dung mẫu. */
export async function applyPlanTemplate(
  actor: M02Actor,
  lessonId: string,
  raw: unknown,
) {
  const parsed = lessonPlanApplyTemplateSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const input = parsed.data;
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const lesson = await lessonFor(tx, workspaceId, lessonId);
      assertLessonWritable(lesson);
      const template = await tx.lessonPlanTemplate.findFirst({
        where: { workspaceId, id: input.templateId },
      });
      if (!template) throw m04Error("PLAN_TEMPLATE_NOT_FOUND");
      const row = await writePlan(
        tx,
        actor,
        workspaceId,
        lesson,
        input.expectedVersion,
        contentOf(template),
      );
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.lessonPlanTemplateApplied,
        targetType: "Lesson",
        targetId: lesson.id,
        workspaceId,
        after: { templateId: template.id },
        requestId: actor.requestId,
      });
      return planDto(row);
    },
  );
}

// ---------------------------------------------------------------------------
// Mẫu giáo án (Q08: theo workspace, tối đa 30)
// ---------------------------------------------------------------------------

function templateDto(
  row: {
    id: string;
    name: string;
    version: number;
    updatedAt: Date;
  } & PlanColumns,
) {
  const content = contentOf(row);
  return {
    id: row.id,
    name: row.name,
    version: row.version,
    updatedAt: row.updatedAt,
    stepCount: content.steps.length,
    minutes: lessonPlanMinutes(content.steps),
    ...content,
  };
}

export async function listPlanTemplates(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.lessonPlanTemplate.findMany({
        where: { workspaceId },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      });
      return {
        items: rows.map(templateDto),
        max: LESSON_PLAN_LIMITS.templatesMax,
      };
    },
  );
}

export async function getPlanTemplate(actor: M02Actor, templateId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.lessonPlanTemplate.findFirst({
        where: { workspaceId, id: idSchema.parse(templateId) },
      });
      if (!row) throw m04Error("PLAN_TEMPLATE_NOT_FOUND");
      return templateDto(row);
    },
  );
}

function templateLimitViolation(error: unknown) {
  return String((error as { message?: unknown })?.message ?? error).includes(
    "M04_PLAN_TEMPLATE_LIMIT",
  );
}

/** Tạo mẫu từ giáo án của một buổi (Lưu thành mẫu) hoặc từ nội dung gửi kèm. */
export async function createPlanTemplate(actor: M02Actor, raw: unknown) {
  const parsed = lessonPlanTemplateCreateSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const input = parsed.data;
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      let content: LessonPlanContent;
      if ("fromLessonId" in input) {
        const lesson = await lessonFor(tx, workspaceId, input.fromLessonId);
        const row = await tx.lessonPlan.findFirst({
          where: { workspaceId, lessonId: lesson.id },
        });
        content = contentOf(row);
        if (!row || lessonPlanIsEmpty(content))
          throw m04Error("LESSON_PLAN_SOURCE_EMPTY");
      } else {
        const { name: _name, ...rest } = input;
        void _name;
        content = rest;
      }
      const count = await tx.lessonPlanTemplate.count({
        where: { workspaceId },
      });
      if (count >= LESSON_PLAN_LIMITS.templatesMax)
        throw m04Error("PLAN_TEMPLATE_LIMIT", {
          max: LESSON_PLAN_LIMITS.templatesMax,
        });
      let row;
      try {
        row = await tx.lessonPlanTemplate.create({
          data: {
            workspaceId,
            name: input.name,
            createdById: actor.id,
            version: 1,
            ...columnsOf(content),
          },
        });
      } catch (error) {
        if (templateLimitViolation(error))
          throw m04Error("PLAN_TEMPLATE_LIMIT", {
            max: LESSON_PLAN_LIMITS.templatesMax,
          });
        throw error;
      }
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.planTemplateCreated,
        targetType: "LessonPlanTemplate",
        targetId: row.id,
        workspaceId,
        requestId: actor.requestId,
      });
      return templateDto(row);
    },
  );
}

/** Đổi tên và/hoặc nội dung mẫu (`expectedVersion`). */
export async function updatePlanTemplate(
  actor: M02Actor,
  templateId: string,
  raw: unknown,
) {
  const parsed = lessonPlanTemplateUpdateSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const { expectedVersion, name, ...patch } = parsed.data;
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const id = idSchema.parse(templateId);
      const current = await tx.lessonPlanTemplate.findFirst({
        where: { workspaceId, id },
      });
      if (!current) throw m04Error("PLAN_TEMPLATE_NOT_FOUND");
      const content = { ...contentOf(current), ...patch };
      const updated = await tx.lessonPlanTemplate.updateMany({
        where: { workspaceId, id, version: expectedVersion },
        data: {
          ...(name ? { name } : {}),
          ...columnsOf(content),
          version: { increment: 1 },
        },
      });
      if (!updated.count)
        throw m04Error(
          "PLAN_TEMPLATE_STALE",
          { current: current.version },
          409,
        );
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.planTemplateUpdated,
        targetType: "LessonPlanTemplate",
        targetId: id,
        workspaceId,
        requestId: actor.requestId,
      });
      return templateDto(
        await tx.lessonPlanTemplate.findUniqueOrThrow({ where: { id } }),
      );
    },
  );
}

export async function deletePlanTemplate(actor: M02Actor, templateId: string) {
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const id = idSchema.parse(templateId);
      const removed = await tx.lessonPlanTemplate.deleteMany({
        where: { workspaceId, id },
      });
      if (!removed.count) throw m04Error("PLAN_TEMPLATE_NOT_FOUND");
      await writeAudit(tx, {
        actorId: actor.id,
        action: M04_EVENTS.planTemplateDeleted,
        targetType: "LessonPlanTemplate",
        targetId: id,
        workspaceId,
        requestId: actor.requestId,
      });
      return { id, deleted: true };
    },
  );
}

// ---------------------------------------------------------------------------
// Tổng quan lớp (mục "Tổng quát")
// ---------------------------------------------------------------------------

export async function getClassSyllabus(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const klass = await classFor(tx, workspaceId, classId);
      const [row, publication] = await Promise.all([
        tx.classSyllabus.findFirst({
          where: { workspaceId, classId: klass.id },
        }),
        tx.classSyllabusPublication.findFirst({
          where: { workspaceId, classId: klass.id },
          include: { currentRevision: true },
        }),
      ]);
      return {
        overview: row?.overview ?? "",
        version: row?.version ?? 0,
        updatedAt: row?.updatedAt ?? null,
        writable: classWritable(klass.status),
        publishable: classPublishes(klass.status),
        classVersion: klass.version,
        publication: {
          visibility: publication?.visibility ?? "NEVER",
          version: publication?.version ?? 0,
          publishedAt: publication?.publishedAt ?? null,
          revisionNo: publication?.currentRevision?.revisionNo ?? null,
          currentOverview: publication?.currentRevision?.overview ?? null,
          hasUnpublishedChanges:
            publication?.currentRevision != null &&
            publication.currentRevision.contentHash !==
              syllabusContentHash(row?.overview ?? ""),
        },
      };
    },
  );
}

/** Tự lưu tổng quan lớp (`expectedVersion`, 0 khi chưa có). */
export async function saveClassSyllabus(
  actor: M02Actor,
  classId: string,
  raw: unknown,
) {
  const parsed = classSyllabusSaveSchema.safeParse(raw);
  if (!parsed.success)
    throw m04Error("LESSON_PLAN_INVALID", { issues: parsed.error.issues });
  const input = parsed.data;
  const id = idSchema.parse(classId);
  return teacherTransaction(actor, { write: true }, ({ tx, workspaceId }) =>
    lockClass(tx, workspaceId, [id], async () => {
      const klass = await classFor(tx, workspaceId, id);
      if (!classWritable(klass.status))
        throw m04Error("LESSON_PLAN_LOCKED", { classStatus: klass.status });
      const existing = await tx.classSyllabus.findFirst({
        where: { workspaceId, classId: klass.id },
        select: { version: true },
      });
      if (!existing) {
        if (input.expectedVersion !== 0)
          throw m04Error("SYLLABUS_STALE", { current: 0 }, 409);
        const row = await tx.classSyllabus
          .create({
            data: {
              workspaceId,
              classId: klass.id,
              overview: input.overview,
              updatedById: actor.id,
              version: 1,
            },
          })
          .catch(() => {
            throw m04Error("SYLLABUS_STALE", undefined, 409);
          });
        await signalSync(tx, "program_draft_changed", klass.id, [actor.id]);
        return { version: row.version, updatedAt: row.updatedAt };
      }
      const updated = await tx.classSyllabus.updateMany({
        where: {
          workspaceId,
          classId: klass.id,
          version: input.expectedVersion,
        },
        data: {
          overview: input.overview,
          updatedById: actor.id,
          version: { increment: 1 },
        },
      });
      if (!updated.count)
        throw m04Error("SYLLABUS_STALE", { current: existing.version }, 409);
      const row = await tx.classSyllabus.findUniqueOrThrow({
        where: { classId: klass.id },
      });
      await signalSync(tx, "program_draft_changed", klass.id, [actor.id]);
      return { version: row.version, updatedAt: row.updatedAt };
    }),
  );
}
