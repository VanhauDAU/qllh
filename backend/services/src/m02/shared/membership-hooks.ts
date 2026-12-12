/**
 * Registry hiệu ứng khi membership chuyển sang `ACTIVE` (M05 F-01, thiết kế M05
 * mục 8.3): nhận lời mời, giáo viên thêm/cấp tài khoản, quay lại sau tạm nghỉ,
 * mở lại lớp. Chạy TRONG transaction của coordinator, sau khi đã ghi
 * `Membership` + `MembershipChange`, khi lớp đang bị khóa.
 *
 * Ngữ cảnh có thể là giáo viên, worker hoặc học viên nhận lời mời
 * (`INVITATION_ACCEPT`), nên hook không được giả định đọc/ghi được mọi bảng.
 * Sửa lịch sử membership (`applyMembershipHistory` của M03) KHÔNG chạy hook.
 */
import type { Prisma } from "@qllh/database";

export type MembershipActivation = {
  tx: Prisma.TransactionClient;
  workspaceId: string;
  classId: string;
  membershipId: string;
  /** `JOINED`: vào lớp lần đầu; `RETURNED`: quay lại hoặc lớp mở lại. */
  reason: "JOINED" | "RETURNED";
  now: Date;
  actorId: string;
  requestId: string;
};

export type MembershipHook = {
  key: string;
  onActivated(context: MembershipActivation): Promise<void>;
};

const hooks = new Map<string, MembershipHook>();

export function registerMembershipHook(hook: MembershipHook) {
  // Như completion registry: HMR khi dev có thể nạp lại module đăng ký.
  if (hooks.has(hook.key) && process.env.NODE_ENV === "production")
    throw new Error(`DUPLICATE_MEMBERSHIP_HOOK:${hook.key}`);
  hooks.set(hook.key, hook);
}

export async function runMembershipHooks(context: MembershipActivation) {
  for (const hook of hooks.values()) await hook.onActivated(context);
}

export function membershipHookKeys() {
  return [...hooks.keys()];
}
