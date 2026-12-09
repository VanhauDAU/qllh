/**
 * Ngày nghỉ (Q08, SCHEDULE-014): hệ thống do Admin nhập, workspace do giáo
 * viên. Chỉ dùng khi xem trước/tạo lịch; không tự hủy buổi đã có.
 */
import { z } from "zod";
import { actorTransaction } from "@qllh/database";
import { holidayInputSchema, holidayQuerySchema } from "@qllh/domain";
import {
  requireAdmin,
  uniqueViolation,
  writeAudit,
  type M01Actor,
} from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../../m02/shared";
import { m03Error, M03_EVENTS } from "../shared";

const idSchema = z.string().min(1);

function yearRange(year: number) {
  return {
    gte: new Date(`${year}-01-01T00:00:00.000Z`),
    lte: new Date(`${year}-12-31T00:00:00.000Z`),
  };
}

function holidayDto(row: {
  id: string;
  workspaceId: string | null;
  date: Date;
  name: string;
}) {
  return {
    id: row.id,
    date: row.date.toISOString().slice(0, 10),
    name: row.name,
    scope: row.workspaceId ? ("WORKSPACE" as const) : ("SYSTEM" as const),
  };
}

async function mapHolidayError<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    const meta = uniqueViolation(error);
    if (meta?.includes("holiday")) throw m03Error("HOLIDAY_EXISTS");
    throw error;
  }
}

/** Ngày nghỉ hệ thống + workspace trong một năm (giáo viên). */
export async function listHolidays(actor: M02Actor, rawQuery: unknown) {
  const query = holidayQuerySchema.parse(rawQuery);
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const rows = await tx.holiday.findMany({
        where: {
          OR: [{ workspaceId: null }, { workspaceId }],
          date: yearRange(query.year),
        },
        orderBy: [{ date: "asc" }, { workspaceId: "asc" }],
      });
      return rows.map(holidayDto);
    },
  );
}

export async function createHoliday(actor: M02Actor, rawInput: unknown) {
  const input = holidayInputSchema.parse(rawInput);
  return mapHolidayError(() =>
    teacherTransaction(actor, { write: true }, async ({ tx, workspaceId }) => {
      const row = await tx.holiday.create({
        data: {
          workspaceId,
          date: new Date(`${input.date}T00:00:00.000Z`),
          name: input.name,
          createdById: actor.id,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.holidayChanged,
        targetType: "Holiday",
        targetId: row.id,
        workspaceId,
        after: { date: input.date, op: "create" },
        requestId: actor.requestId,
      });
      return holidayDto(row);
    }),
  );
}

export async function deleteHoliday(actor: M02Actor, holidayId: string) {
  idSchema.parse(holidayId);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const row = await tx.holiday.findFirst({
        where: { id: holidayId, workspaceId },
      });
      if (!row) throw m03Error("HOLIDAY_NOT_FOUND");
      await tx.holiday.delete({ where: { id: row.id } });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.holidayChanged,
        targetType: "Holiday",
        targetId: row.id,
        workspaceId,
        after: { date: row.date.toISOString().slice(0, 10), op: "delete" },
        requestId: actor.requestId,
      });
      return { id: row.id, deleted: true };
    },
  );
}

// --- Admin: ngày nghỉ hệ thống ---------------------------------------------

export async function listSystemHolidays(actor: M01Actor, rawQuery: unknown) {
  requireAdmin(actor);
  const query = holidayQuerySchema.parse(rawQuery);
  return actorTransaction(actor, async (tx) =>
    (
      await tx.holiday.findMany({
        where: { workspaceId: null, date: yearRange(query.year) },
        orderBy: { date: "asc" },
      })
    ).map(holidayDto),
  );
}

export async function createSystemHoliday(actor: M01Actor, rawInput: unknown) {
  requireAdmin(actor);
  const input = holidayInputSchema.parse(rawInput);
  return mapHolidayError(() =>
    actorTransaction(actor, async (tx) => {
      const row = await tx.holiday.create({
        data: {
          workspaceId: null,
          date: new Date(`${input.date}T00:00:00.000Z`),
          name: input.name,
          createdById: actor.id,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: M03_EVENTS.holidayChanged,
        targetType: "Holiday",
        targetId: row.id,
        after: { date: input.date, op: "create", scope: "SYSTEM" },
        requestId: actor.requestId,
      });
      return holidayDto(row);
    }),
  );
}

export async function deleteSystemHoliday(actor: M01Actor, holidayId: string) {
  requireAdmin(actor);
  idSchema.parse(holidayId);
  return actorTransaction(actor, async (tx) => {
    const row = await tx.holiday.findFirst({
      where: { id: holidayId, workspaceId: null },
    });
    if (!row) throw m03Error("HOLIDAY_NOT_FOUND");
    await tx.holiday.delete({ where: { id: row.id } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: M03_EVENTS.holidayChanged,
      targetType: "Holiday",
      targetId: row.id,
      after: {
        date: row.date.toISOString().slice(0, 10),
        op: "delete",
        scope: "SYSTEM",
      },
      requestId: actor.requestId,
    });
    return { id: row.id, deleted: true };
  });
}
