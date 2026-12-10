/**
 * Lịch chạy liên tục (M02 Q16): chuỗi có `end: { open: true }` chỉ sinh trước
 * `M03_LIMITS.rollingWeeks` tuần. Job hằng ngày gọi `extendOpenRecurrences` để
 * sinh thêm các buổi còn thiếu trong khoảng đó, cho tới khi chuỗi kết thúc
 * (tách chuỗi, kết thúc lớp) hoặc lớp không còn ACTIVE.
 *
 * Buổi mới công bố ngay nếu buổi gần nhất chưa hủy của chuỗi đã công bố (buổi
 * hủy không đổi chính sách công bố của chuỗi — SCH-004); trùng giờ với buổi
 * đã công bố, cần chọn DST hoặc đã qua thì không sinh/để nháp. Không gửi
 * thông báo: học viên thấy buổi mới trong lịch như các buổi khác.
 *
 * Duyệt mọi chuỗi đủ điều kiện theo từng trang (SCH-003), không dừng ở trang
 * đầu: chuỗi tạo sau vẫn được sinh thêm buổi.
 */
import {
  expandRecurrence,
  isOpenRule,
  recurrenceRuleSchema,
} from "@qllh/domain";
import { readM03Settings } from "../shared";
import { findOverlaps, liveLessonCount, loadHolidays, type Tx } from "./common";
import { insertLessons, rollingLastDate } from "./recurrence";

const RECURRENCES_PER_PAGE = 200;

export async function extendOpenRecurrences(
  tx: Tx,
  input: { workspaceId: string; now: Date; pageSize?: number },
) {
  const { workspaceId, now } = input;
  const pageSize = input.pageSize ?? RECURRENCES_PER_PAGE;
  const settings = await readM03Settings(tx, [
    "schedule.max_lessons_per_class",
  ]);
  let created = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await openRecurrencePage(tx, workspaceId, pageSize, cursor);
    for (const recurrence of page)
      created += await extendRecurrence(tx, {
        workspaceId,
        now,
        recurrence,
        maxLessonsPerClass: settings["schedule.max_lessons_per_class"],
      });
    if (page.length < pageSize) return created;
    cursor = page[page.length - 1]!.id;
  }
}

function openRecurrencePage(
  tx: Tx,
  workspaceId: string,
  pageSize: number,
  cursor: string | undefined,
) {
  return tx.recurrence.findMany({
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
          meetingProvider: true,
          meetSpaceName: true,
          meetOwnerEmail: true,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: pageSize,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
}

type OpenRecurrence = Awaited<ReturnType<typeof openRecurrencePage>>[number];

/** Sinh các buổi còn thiếu của một chuỗi; trả số buổi đã tạo. */
async function extendRecurrence(
  tx: Tx,
  input: {
    workspaceId: string;
    now: Date;
    recurrence: OpenRecurrence;
    maxLessonsPerClass: number;
  },
) {
  const { workspaceId, now, recurrence } = input;
  const parsed = recurrenceRuleSchema.safeParse(recurrence.rule);
  if (!parsed.success || !isOpenRule(parsed.data)) return 0;
  const rule = parsed.data;
  const localStartDate = recurrence.localStartDate.toISOString().slice(0, 10);
  const lastDate = rollingLastDate(localStartDate, now, recurrence.timezone);
  const latest = await tx.lesson.findFirst({
    where: { workspaceId, recurrenceId: recurrence.id },
    orderBy: { startsAt: "desc" },
    select: { status: true, localOrigin: true, publishedAt: true },
  });
  // Mốc đã sinh lưu ở chuỗi. Chỉ chuỗi cũ chưa có mốc mới suy từ buổi muộn
  // nhất — buổi đó có thể đã bị dời nên không dùng được làm mốc lâu dài.
  const after =
    recurrence.generatedThrough?.toISOString().slice(0, 10) ??
    (latest?.localOrigin as { localDate?: string } | null)?.localDate ??
    null;
  if (after && after >= lastDate) return 0;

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
    input.maxLessonsPerClass -
    (await liveLessonCount(tx, workspaceId, recurrence.classId));
  const batch = fresh.slice(0, Math.max(0, room));
  // Hết chỗ theo trần buổi/lớp thì mốc dừng ở buổi cuối vừa sinh để lần sau
  // sinh tiếp; còn lại đã xét hết tới `lastDate`.
  const through =
    batch.length < fresh.length ? (batch.at(-1)?.localDate ?? after) : lastDate;
  if (through && through !== after)
    await tx.recurrence.update({
      where: { id: recurrence.id },
      data: { generatedThrough: new Date(`${through}T00:00:00.000Z`) },
    });
  if (batch.length === 0) return 0;
  // Chính sách công bố theo buổi gần nhất CHƯA HỦY; chuỗi chỉ còn buổi hủy
  // thì dựa vào việc buổi gần nhất từng được công bố hay chưa.
  const live =
    latest?.status === "CANCELLED"
      ? await tx.lesson.findFirst({
          where: {
            workspaceId,
            recurrenceId: recurrence.id,
            status: { not: "CANCELLED" },
          },
          orderBy: { startsAt: "desc" },
          select: { status: true },
        })
      : latest;
  const publish = live
    ? live.status === "SCHEDULED" || live.status === "COMPLETED"
    : latest?.publishedAt != null;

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
    publish,
    pastReason: null,
    now,
  });
  return batch.length;
}
