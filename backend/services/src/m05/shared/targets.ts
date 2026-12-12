/**
 * Giao bài đang mở cho người vừa vào/quay lại lớp (F-01, thiết kế 8.3,
 * ASSIGNMENT-014/015). Chỉ bài cả lớp đang mở và còn hạn; bài đã hết hạn giáo
 * viên tự giao riêng. Chạy được trong ngữ cảnh học viên nhận lời mời.
 */
import { M05_EVENTS } from "@qllh/domain";
import {
  registerMembershipHook,
  type MembershipActivation,
} from "../../m02/shared/membership-hooks";
import { recordM05 } from "./events";
import { signalAssignment } from "./signals";

export async function assignOpenAssignments(ctx: MembershipActivation) {
  const rows = await ctx.tx.$queryRaw<
    Array<{ targetId: string; assignmentId: string }>
  >`SELECT * FROM m05_assign_on_activation(
      ${ctx.membershipId}, ${ctx.reason}::"TargetSource")`;
  if (!rows.length) return [];
  await recordM05(ctx.tx, {
    event: M05_EVENTS.targetsAssigned,
    actorId: ctx.actorId,
    workspaceId: ctx.workspaceId,
    requestId: ctx.requestId,
    targetType: "Membership",
    targetId: ctx.membershipId,
    after: { reason: ctx.reason, count: rows.length },
    outbox: {
      dedupeKey: `${ctx.membershipId}:${rows[0]!.targetId}`,
      payload: {
        classId: ctx.classId,
        membershipId: ctx.membershipId,
        targetIds: rows.map((row) => row.targetId),
      },
    },
  });
  for (const row of rows)
    await signalAssignment(ctx.tx, row.assignmentId, "assignments_changed");
  return rows;
}

registerMembershipHook({
  key: "m05.targets",
  onActivated: async (ctx) => {
    await assignOpenAssignments(ctx);
  },
});
