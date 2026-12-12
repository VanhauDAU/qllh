import type { Prisma } from "@qllh/database";

/** Loại thông báo M05 — chữ ở `m05Notify_{kind}`, mức âm ở realtime/catalog. */
export const M05_NOTIFICATION_KINDS = [
  "assignment_published",
  "assignment_due_changed",
  "assignment_changed",
  "assignment_withdrawn",
  "assignment_due_24h",
  "assignment_due_1h",
  "assignment_publish_failed",
  "submission_resubmit_requested",
  "submission_received",
  "grade_returned",
  "grade_corrected",
  "grade_dispute_opened",
  "grade_dispute_resolved",
] as const;
export type M05NotificationKind = (typeof M05_NOTIFICATION_KINDS)[number];

/**
 * Ghi thông báo; trùng (eventId, người nhận, loại) thì bỏ qua, nên chạy lại job
 * không gửi hai lần. Trả số thông báo mới.
 */
export async function notifyM05(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    kind: M05NotificationKind;
    targetType: "Assignment" | "Membership" | "SubmissionAttempt";
    targetId: string;
    params: { classId: string; code?: string; count?: number };
    recipients: ReadonlyArray<{ userId: string; eventId: string }>;
  },
) {
  if (!input.recipients.length) return 0;
  const created = await tx.notification.createMany({
    data: input.recipients.map(({ userId, eventId }) => ({
      userId,
      outboxEventId: eventId,
      workspaceId: input.workspaceId,
      category: input.kind.startsWith("grade_") ? "GRADING" : "ASSIGNMENT",
      kind: input.kind,
      targetType: input.targetType,
      targetId: input.targetId,
      params: input.params,
    })),
    skipDuplicates: true,
  });
  return created.count;
}
