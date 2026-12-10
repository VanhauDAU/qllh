/**
 * Lịch chạy liên tục (M02 Q16): chuỗi có `end: { open: true }` chỉ sinh trước
 * `M03_LIMITS.rollingWeeks` tuần. Job hằng ngày gọi `extendOpenRecurrences` để
 * sinh thêm các buổi còn thiếu trong khoảng đó, cho tới khi chuỗi kết thúc
 * (tách chuỗi, kết thúc lớp) hoặc lớp không còn ACTIVE.
 *
 * Buổi mới công bố ngay nếu buổi gần nhất của chuỗi đã công bố; trùng giờ với
 * buổi đã công bố, cần chọn DST hoặc đã qua thì không sinh/để nháp. Không gửi
 * thông báo: học viên thấy buổi mới trong lịch như các buổi khác.
 */
import {
  expandRecurrence,
  isOpenRule,
  recurrenceRuleSchema,
} from "@qllh/domain";
import { readM03Settings } from "../shared";
import { findOverlaps, liveLessonCount, loadHolidays, type Tx } from "./common";
import { insertLessons, rollingLastDate } from "./recurrence";

const RECURRENCES_PER_RUN = 200;

export async function extendOpenRecurrences(
  tx: Tx,
  input: { workspaceId: string; now: Date },
) {
  const { workspaceId, now } = input;
  const settings = await readM03Settings(tx, [
    "schedule.max_lessons_per_class",
  ]);
  const recurrences = await tx.recurrence.findMany({
    where: {
      workspaceId,
      status: "ACTIVE",
      rule: { path: ["end", "open"], equals: true },
      classroom: { status: "ACTIVE" },
    },
    include: {
      classroom: {
        select: {
          id: true,
          mode: true,
          location: true,
          meetingUrlCipher: true,
          meetingUrlKeyVer: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
    take: RECURRENCES_PER_RUN,
  });

  let created = 0;
  for (const recurrence of recurrences) {
    const parsed = recurrenceRuleSchema.safeParse(recurrence.rule);
    if (!parsed.success || !isOpenRule(parsed.data)) continue;
    const rule = parsed.data;
    const localStartDate = recurrence.localStartDate
      .toISOString()
      .slice(0, 10);
    const lastDate = rollingLastDate(localStartDate, now, recurrence.timezone);
    const latest = await tx.lesson.findFirst({
      where: { workspaceId, recurrenceId: recurrence.id },
      orderBy: { startsAt: "desc" },
      select: { status: true, localOrigin: true },
    });
    const after =
      (latest?.localOrigin as { localDate?: string } | null)?.localDate ?? null;
    if (after && after >= lastDate) continue;

    const holidays = await loadHolidays(
      tx,
      workspaceId,
      after ?? localStartDate,
      lastDate,
    );
    const { rows } = expandRecurrence({
      rule,
      timezone: recurrence.timezone,
      localStartDate,
      holidays,
      maxRows: 5000,
      lastDate,
    });
    const fresh = rows.filter(
      (row) =>
        row.status === "OK" &&
        row.startsAt &&
        row.endsAt &&
        row.startsAt.getTime() > now.getTime() &&
        (!after || row.localDate > after),
    );
    const room =
      settings["schedule.max_lessons_per_class"] -
      (await liveLessonCount(tx, workspaceId, recurrence.classId));
    const batch = fresh.slice(0, Math.max(0, room));
    if (batch.length === 0) continue;

    const hits = await findOverlaps(tx, {
      workspaceId,
      ranges: batch.map((row) => ({
        startsAt: row.startsAt!,
        endsAt: row.endsAt!,
      })),
      statuses: ["SCHEDULED", "COMPLETED"],
    });
    const conflicted = new Set(hits.map((hit) => hit.idx - 1));
    await insertLessons(tx, {
      actorId: recurrence.createdById,
      workspaceId,
      classroom: recurrence.classroom,
      recurrenceId: recurrence.id,
      timezone: recurrence.timezone,
      title: null,
      rows: batch.map((row, index) => ({
        row,
        flags: conflicted.has(index) ? ["CONFLICT"] : [],
      })),
      publish:
        latest?.status === "SCHEDULED" || latest?.status === "COMPLETED",
      pastReason: null,
      now,
    });
    created += batch.length;
  }
  return created;
}
