/**
 * Trạng thái membership tại một thời điểm và khoảng hiệu lực (thiết kế M03
 * mục 8.1, 8.6; M03-D06). Cùng logic với hàm SQL `m03_status_at`,
 * `m03_episode_window` (migration M03) — test đối chiếu hai bên bằng một bảng ca.
 * Thứ tự bản ghi: effectiveAt, rồi recordedAt, rồi id; bỏ bản ghi voidedAt.
 */
import type { Prisma } from "@qllh/database";
import type { MembershipStatus, RosterIneligibleReason } from "@qllh/domain";

export type MembershipChangeFact = {
  id: string;
  membershipId: string;
  toStatus: MembershipStatus;
  effectiveAt: Date;
  recordedAt: Date;
  voidedAt: Date | null;
};

const TERMINAL: readonly MembershipStatus[] = [
  "WITHDRAWN",
  "TRANSFERRED",
  "COMPLETED",
];

function ordered(changes: readonly MembershipChangeFact[]) {
  return changes
    .filter((change) => change.voidedAt === null)
    .sort(
      (a, b) =>
        a.effectiveAt.getTime() - b.effectiveAt.getTime() ||
        a.recordedAt.getTime() - b.recordedAt.getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

/** Trạng thái hiệu lực tại `at` (null = chưa vào lớp tại thời điểm đó). */
export function statusAt(
  changes: readonly MembershipChangeFact[],
  at: Date,
): MembershipStatus | null {
  let status: MembershipStatus | null = null;
  for (const change of ordered(changes)) {
    if (change.effectiveAt.getTime() > at.getTime()) break;
    status = change.toStatus;
  }
  return status;
}

/**
 * Khoảng hiệu lực [startAt, endAt) của một membership: từ lần vào lớp đầu
 * tiên tới lúc vào trạng thái kết thúc hiện tại; endAt = null khi còn
 * ACTIVE/PAUSED. startAt = null khi chưa có bản ghi nào.
 */
export function episodeWindow(changes: readonly MembershipChangeFact[]) {
  const list = ordered(changes);
  const first = list[0];
  const last = list[list.length - 1];
  return {
    startAt: first?.effectiveAt ?? null,
    endAt: last && TERMINAL.includes(last.toStatus) ? last.effectiveAt : null,
  };
}

/** Buổi bắt đầu lúc `startsAt` có nằm trong khoảng hiệu lực không (lịch học viên). */
export function isInEpisode(
  window: { startAt: Date | null; endAt: Date | null },
  startsAt: Date,
) {
  if (!window.startAt) return false;
  if (startsAt.getTime() < window.startAt.getTime()) return false;
  return !window.endAt || startsAt.getTime() < window.endAt.getTime();
}

/** Phân loại roster của một buổi (mục 8.6). */
export function rosterEligibility(
  changes: readonly MembershipChangeFact[],
  lessonStartsAt: Date,
):
  | { eligible: true; ineligibleReason: null }
  | { eligible: false; ineligibleReason: RosterIneligibleReason } {
  const status = statusAt(changes, lessonStartsAt);
  if (status === null)
    return { eligible: false, ineligibleReason: "JOINED_AFTER_START" };
  if (status === "PAUSED")
    return { eligible: false, ineligibleReason: "PAUSED_AT_START" };
  if (status === "ACTIVE") return { eligible: true, ineligibleReason: null };
  return { eligible: false, ineligibleReason: "LEFT_BEFORE_START" };
}

/** Nạp lịch sử thay đổi (kể cả bản đã vô hiệu, để hàm thuần tự lọc) theo membership. */
export async function loadMembershipChanges(
  tx: Prisma.TransactionClient,
  membershipIds: readonly string[],
) {
  const rows = await tx.membershipChange.findMany({
    where: { membershipId: { in: [...membershipIds] } },
    select: {
      id: true,
      membershipId: true,
      toStatus: true,
      effectiveAt: true,
      recordedAt: true,
      voidedAt: true,
    },
  });
  const byMembership = new Map<string, MembershipChangeFact[]>();
  for (const id of membershipIds) byMembership.set(id, []);
  for (const row of rows) byMembership.get(row.membershipId)?.push(row);
  return byMembership;
}
