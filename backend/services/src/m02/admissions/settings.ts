/**
 * Cài đặt tuyển sinh của lớp và phiên bản form (ADMISSION-002..007).
 * Sửa form tạo phiên bản mới; đơn cũ giữ formVersionId cũ (snapshot).
 */
import {
  admissionFormConfigSchema,
  admissionSettingsSchema,
  defaultAdmissionFormConfig,
  effectiveAdmission,
  type AdmissionFormConfig,
} from "@qllh/domain";
import type { Prisma } from "@qllh/database";
import { assertExpectedVersion } from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { dbNow } from "../shared/coordinator";
import { m02Error } from "../shared/errors";
import { M02_EVENTS } from "../shared/events";
import { feeTermsView } from "../shared/fees";
import { jsonObject, ownedClass, record } from "./common";

function admissionView(
  classroom: {
    id: string;
    status: "DRAFT" | "ACTIVE" | "COMPLETED" | "ARCHIVED";
    admissionStatus: "NOT_OPEN" | "OPEN" | "CLOSED";
    admissionOpensAt: Date | null;
    admissionClosesAt: Date | null;
    publicEnabled: boolean;
    seatDisplay: "EXACT" | "STATUS_ONLY";
    showFee: boolean;
    version: number;
    code: string;
  },
  workspaceActive: boolean,
  now: Date,
) {
  return {
    classId: classroom.id,
    classCode: classroom.code,
    admissionStatus: classroom.admissionStatus,
    opensAt: classroom.admissionOpensAt,
    closesAt: classroom.admissionClosesAt,
    publicEnabled: classroom.publicEnabled,
    seatDisplay: classroom.seatDisplay,
    showFee: classroom.showFee,
    version: classroom.version,
    effective: effectiveAdmission(
      {
        classStatus: classroom.status,
        workspaceActive,
        admissionStatus: classroom.admissionStatus,
        opensAt: classroom.admissionOpensAt,
        closesAt: classroom.admissionClosesAt,
      },
      now,
    ),
  };
}

export async function getAdmissionSettings(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await ownedClass(tx, workspaceId, classId);
      const workspace = await tx.workspace.findUniqueOrThrow({
        where: { id: workspaceId },
        select: { status: true, slug: true },
      });
      const form = await currentFormVersion(tx, workspaceId, classId);
      return {
        ...admissionView(
          classroom,
          workspace.status === "ACTIVE",
          await dbNow(tx),
        ),
        workspaceSlug: workspace.slug,
        form: form
          ? {
              id: form.id,
              version: form.version,
              config: form.config,
              createdAt: form.createdAt,
            }
          : {
              id: null,
              version: 0,
              config: defaultAdmissionFormConfig,
              createdAt: null,
            },
      };
    },
  );
}

export async function updateAdmissionSettings(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const input = admissionSettingsSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const classroom = await ownedClass(tx, workspaceId, classId);
      if (classroom.status !== "DRAFT" && classroom.status !== "ACTIVE")
        throw m02Error("CLASS_STATE_INVALID");
      assertExpectedVersion(classroom.version, input.expectedVersion);
      const updated = await tx.classroom.update({
        where: { id: classroom.id },
        data: {
          admissionStatus: input.admissionStatus,
          admissionOpensAt: input.opensAt ? new Date(input.opensAt) : null,
          admissionClosesAt: input.closesAt ? new Date(input.closesAt) : null,
          publicEnabled: input.publicEnabled,
          seatDisplay: input.seatDisplay,
          showFee: input.showFee,
          version: { increment: 1 },
        },
      });
      // Mở tuyển lần đầu: tạo form mặc định để đơn luôn gắn một phiên bản.
      if (input.admissionStatus === "OPEN")
        await ensureFormVersion(tx, workspaceId, classId, actor.id);
      await record(tx, {
        event: M02_EVENTS.admissionSettingsChanged,
        actorId: actor.id,
        workspaceId,
        targetType: "Classroom",
        targetId: classId,
        requestId: actor.requestId,
        dedupeKey: `${M02_EVENTS.admissionSettingsChanged}:${classId}:${updated.version}`,
        before: {
          admissionStatus: classroom.admissionStatus,
          publicEnabled: classroom.publicEnabled,
        },
        after: {
          admissionStatus: updated.admissionStatus,
          publicEnabled: updated.publicEnabled,
        },
      });
      return admissionView(updated, true, await dbNow(tx));
    },
  );
}

export async function currentFormVersion(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  return tx.admissionFormVersion.findFirst({
    where: { workspaceId, classId },
    orderBy: { version: "desc" },
  });
}

async function ensureFormVersion(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
  actorId: string,
) {
  const current = await currentFormVersion(tx, workspaceId, classId);
  if (current) return current;
  return tx.admissionFormVersion.create({
    data: {
      workspaceId,
      classId,
      version: 1,
      config: jsonObject(defaultAdmissionFormConfig),
      createdById: actorId,
    },
  });
}

export async function listFormVersions(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      const versions = await tx.admissionFormVersion.findMany({
        where: { workspaceId, classId },
        orderBy: { version: "desc" },
        select: {
          id: true,
          version: true,
          config: true,
          createdAt: true,
          _count: { select: { applications: true } },
        },
      });
      return versions.map(({ _count, ...version }) => ({
        ...version,
        applicationCount: _count.applications,
      }));
    },
  );
}

/** Xuất bản phiên bản form mới; không sửa phiên bản cũ (trigger chặn). */
export async function publishFormVersion(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
) {
  const config: AdmissionFormConfig = admissionFormConfigSchema.parse(
    (rawInput as { config?: unknown } | null)?.config,
  );
  const ids = config.customQuestions.map((question) => question.id);
  if (new Set(ids).size !== ids.length)
    throw m02Error(
      "APPLICATION_STATE_INVALID",
      { field: "customQuestions" },
      400,
    );
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const classroom = await ownedClass(tx, workspaceId, classId);
      if (classroom.status !== "DRAFT" && classroom.status !== "ACTIVE")
        throw m02Error("CLASS_STATE_INVALID");
      const current = await currentFormVersion(tx, workspaceId, classId);
      const created = await tx.admissionFormVersion.create({
        data: {
          workspaceId,
          classId,
          version: (current?.version ?? 0) + 1,
          config: jsonObject(config),
          createdById: actor.id,
        },
      });
      await record(tx, {
        event: M02_EVENTS.admissionFormPublished,
        actorId: actor.id,
        workspaceId,
        targetType: "AdmissionFormVersion",
        targetId: created.id,
        requestId: actor.requestId,
        dedupeKey: `${M02_EVENTS.admissionFormPublished}:${created.id}`,
        after: { classId, version: created.version },
      });
      return {
        id: created.id,
        version: created.version,
        config,
        createdAt: created.createdAt,
      };
    },
  );
}

/** Lớp để chọn trong màn tuyển sinh/lời mời (không gồm lớp đã lưu trữ/xóa). */
export async function listAdmissionClasses(actor: M02Actor) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.classroom.findMany({
        where: {
          workspaceId,
          status: { in: ["DRAFT", "ACTIVE", "COMPLETED"] },
        },
        orderBy: [{ status: "asc" }, { code: "asc" }],
        select: {
          id: true,
          code: true,
          name: true,
          status: true,
          capacity: true,
          baseFee: true,
          feeUnit: true,
          feePolicy: true,
        },
        take: 500,
      });
      return rows.map((row) => ({ ...row, ...feeTermsView(row) }));
    },
  );
}
