/**
 * Truy vấn danh mục cho Admin (ADMIN-015, ADMIN-023, ADMIN-024, ADMIN-029,
 * ADMIN-031). Chỉ trả projection được phép; không đọc nội dung nghiệp vụ tenant.
 */
import { actorTransaction, type Prisma } from "@qllh/database";
import { DomainError } from "@qllh/domain";
import { requireAdmin, type M01Actor, writeAudit } from "./shared";

export type PageInput = { page?: number; pageSize?: number };
export type Page<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

function paging(input: PageInput) {
  const pageSize = Math.min(Math.max(Math.trunc(input.pageSize ?? 20), 5), 100);
  const page = Math.max(Math.trunc(input.page ?? 1), 1);
  return { page, pageSize, skip: (page - 1) * pageSize };
}

function toPage<T>(
  items: T[],
  total: number,
  { page, pageSize }: { page: number; pageSize: number },
): Page<T> {
  return {
    items,
    total,
    page,
    pageSize,
    pageCount: Math.max(Math.ceil(total / pageSize), 1),
  };
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[]) {
  return allowed.includes(value as T) ? (value as T) : undefined;
}

function dayStart(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00+07:00`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function dayEnd(value?: string) {
  const start = dayStart(value);
  return start ? new Date(start.getTime() + 86_400_000) : undefined;
}

const userStatuses = [
  "PENDING_ACTIVATION",
  "ACTIVE",
  "LOCKED",
  "DELETION_PENDING",
  "DELETED",
] as const;
const workspaceStatuses = [
  "ACTIVE",
  "LOCKED",
  "CLOSURE_PENDING",
  "ARCHIVED",
] as const;

export type TeacherSearchInput = PageInput & {
  query?: string;
  status?: string;
  source?: string;
  createdFrom?: string;
  createdTo?: string;
  sort?: string;
};

/** ADMIN-015: tìm theo tên/email/điện thoại/ID, lọc trạng thái, nguồn, ngày. */
export async function searchTeachers(
  actor: M01Actor,
  input: TeacherSearchInput = {},
) {
  requireAdmin(actor);
  const range = paging(input);
  const query = input.query?.trim();
  const status = oneOf(input.status, userStatuses);
  const source = oneOf(input.source, ["referral", "admin"] as const);
  const createdFrom = dayStart(input.createdFrom);
  const createdTo = dayEnd(input.createdTo);
  const sort = oneOf(input.sort, [
    "newest",
    "oldest",
    "name",
    "storage",
  ] as const);
  return actorTransaction(actor, async (tx) => {
    const referredEmails = source
      ? (
          await tx.teacherReferral.findMany({
            where: { status: "APPROVED" },
            select: { email: true },
          })
        ).map((item) => item.email)
      : [];
    const where: Prisma.UserWhereInput = {
      role: "TEACHER",
      ...(status ? { status } : { status: { not: "DELETED" } }),
      ...(source === "referral" ? { email: { in: referredEmails } } : {}),
      ...(source === "admin" ? { email: { notIn: referredEmails } } : {}),
      ...(createdFrom || createdTo
        ? { createdAt: { gte: createdFrom, lt: createdTo } }
        : {}),
      ...(query
        ? {
            OR: [
              { id: query },
              { name: { contains: query, mode: "insensitive" } },
              { email: { contains: query, mode: "insensitive" } },
              { phoneE164: { contains: query.replace(/\s+/g, "") } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput[] =
      sort === "oldest"
        ? [{ createdAt: "asc" }]
        : sort === "name"
          ? [{ name: "asc" }]
          : [{ createdAt: "desc" }];
    const [total, rows] = await Promise.all([
      tx.user.count({ where }),
      tx.user.findMany({
        where,
        orderBy,
        skip: sort === "storage" ? undefined : range.skip,
        take: sort === "storage" ? undefined : range.pageSize,
        select: {
          id: true,
          name: true,
          email: true,
          phoneE164: true,
          status: true,
          image: true,
          createdAt: true,
          accountLocks: {
            where: { releasedAt: null },
            orderBy: { startsAt: "desc" },
            select: {
              id: true,
              kind: true,
              reason: true,
              startsAt: true,
              expiresAt: true,
            },
          },
          workspaces: {
            select: {
              id: true,
              name: true,
              slug: true,
              status: true,
              limits: true,
              usage: true,
              provisionings: {
                orderBy: { createdAt: "desc" },
                take: 1,
                select: {
                  id: true,
                  status: true,
                  sentAt: true,
                  expiresAt: true,
                },
              },
            },
          },
        },
      }),
    ]);
    const emails = new Set(referredEmails);
    let items = rows.map((row) => ({
      ...row,
      source: emails.size && emails.has(row.email) ? "referral" : "admin",
    }));
    // Usage nằm ở bảng 1-1 của workspace; V1 có ít giáo viên nên sắp xếp
    // trong bộ nhớ sau khi đã lọc là đủ và giữ truy vấn đơn giản.
    if (sort === "storage")
      items = items
        .sort((a, b) =>
          Number(
            (b.workspaces[0]?.usage?.readyBytes ?? 0n) -
              (a.workspaces[0]?.usage?.readyBytes ?? 0n),
          ),
        )
        .slice(range.skip, range.skip + range.pageSize);
    return toPage(items, total, range);
  });
}

export type TeacherRow = Awaited<
  ReturnType<typeof searchTeachers>
>["items"][number];

export type WorkspaceSearchInput = PageInput & {
  query?: string;
  status?: string;
  usage?: string;
  sort?: string;
};

/** WS-014/WS-015/ADMIN-024: danh sách workspace kèm hạn mức và dung lượng. */
export async function searchWorkspaces(
  actor: M01Actor,
  input: WorkspaceSearchInput = {},
) {
  requireAdmin(actor);
  const range = paging(input);
  const query = input.query?.trim();
  const status = oneOf(input.status, workspaceStatuses);
  const usage = oneOf(input.usage, ["warning", "full"] as const);
  const sort = oneOf(input.sort, [
    "usage",
    "name",
    "newest",
    "oldest",
  ] as const);
  return actorTransaction(actor, async (tx) => {
    const where: Prisma.WorkspaceWhereInput = {
      ...(status ? { status } : {}),
      ...(query
        ? {
            OR: [
              { id: query },
              { name: { contains: query, mode: "insensitive" } },
              { slug: { contains: query.toLowerCase() } },
              { owner: { email: { contains: query, mode: "insensitive" } } },
              { owner: { name: { contains: query, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const orderBy: Prisma.WorkspaceOrderByWithRelationInput[] =
      sort === "name"
        ? [{ name: "asc" }]
        : sort === "oldest"
          ? [{ createdAt: "asc" }]
          : sort === "newest"
            ? [{ createdAt: "desc" }]
            : [{ usage: { readyBytes: "desc" } }, { createdAt: "desc" }];
    const rows = await tx.workspace.findMany({
      where,
      orderBy,
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        closureEffectiveAt: true,
        owner: {
          select: { id: true, name: true, email: true, status: true },
        },
        limits: true,
        usage: true,
      },
    });
    // Ngưỡng cảnh báo WS-012: 80% và 100%.
    const ratio = (row: (typeof rows)[number]) =>
      row.limits && row.limits.storageBytes > 0n
        ? Number(
            (((row.usage?.readyBytes ?? 0n) +
              (row.usage?.reservedBytes ?? 0n)) *
              1000n) /
              row.limits.storageBytes,
          ) / 1000
        : 0;
    const filtered = usage
      ? rows.filter((row) =>
          usage === "full" ? ratio(row) >= 1 : ratio(row) >= 0.8,
        )
      : rows;
    const items = filtered
      .slice(range.skip, range.skip + range.pageSize)
      .map((row) => ({ ...row, usageRatio: ratio(row) }));
    return toPage(items, filtered.length, range);
  });
}

export type WorkspaceRow = Awaited<
  ReturnType<typeof searchWorkspaces>
>["items"][number];

/** Tổng dung lượng toàn hệ thống theo loại cho trang Lưu trữ (ADMIN-024). */
export async function getStorageSummary(actor: M01Actor) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const [usage, limits, workspaces] = await Promise.all([
      tx.workspaceUsage.aggregate({
        _sum: {
          readyBytes: true,
          reservedBytes: true,
          mediaBytes: true,
          documentBytes: true,
          submissionBytes: true,
        },
      }),
      tx.workspaceLimit.aggregate({ _sum: { storageBytes: true } }),
      tx.workspace.count({ where: { status: { not: "ARCHIVED" } } }),
    ]);
    return {
      workspaces,
      readyBytes: usage._sum.readyBytes ?? 0n,
      reservedBytes: usage._sum.reservedBytes ?? 0n,
      mediaBytes: usage._sum.mediaBytes ?? 0n,
      documentBytes: usage._sum.documentBytes ?? 0n,
      submissionBytes: usage._sum.submissionBytes ?? 0n,
      quotaBytes: limits._sum.storageBytes ?? 0n,
    };
  });
}

export type AuditSearchInput = PageInput & {
  action?: string;
  targetType?: string;
  from?: string;
  to?: string;
};

/** ADMIN-031: đọc/lọc nhật ký, không sửa/xóa. */
export async function listAuditEvents(
  actor: M01Actor,
  input: AuditSearchInput = {},
) {
  requireAdmin(actor);
  const range = paging(input);
  const action = input.action?.trim();
  const targetType = input.targetType?.trim();
  const from = dayStart(input.from);
  const to = dayEnd(input.to);
  return actorTransaction(actor, async (tx) => {
    const where: Prisma.AuditEventWhereInput = {
      ...(action ? { action: { startsWith: action } } : {}),
      ...(targetType ? { targetType } : {}),
      ...(from || to ? { createdAt: { gte: from, lt: to } } : {}),
    };
    const [total, items, targetTypes] = await Promise.all([
      tx.auditEvent.count({ where }),
      tx.auditEvent.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: range.skip,
        take: range.pageSize,
        select: {
          id: true,
          action: true,
          targetType: true,
          targetId: true,
          actorId: true,
          reason: true,
          createdAt: true,
          actor: { select: { name: true, email: true, role: true } },
        },
      }),
      tx.auditEvent.findMany({
        distinct: ["targetType"],
        select: { targetType: true },
        orderBy: { targetType: "asc" },
      }),
    ]);
    return {
      ...toPage(items, total, range),
      targetTypes: targetTypes.map((item) => item.targetType),
    };
  });
}

const deliveryStatuses = [
  "PENDING",
  "SENT",
  "SKIPPED",
  "FAILED_RETRYABLE",
  "FAILED_FINAL",
] as const;

/** ADMIN-023: trạng thái gửi email; không có body/token/link. */
export async function listEmailDeliveries(
  actor: M01Actor,
  input: PageInput & { status?: string } = {},
) {
  requireAdmin(actor);
  const range = paging(input);
  const status = oneOf(input.status, deliveryStatuses);
  return actorTransaction(actor, async (tx) => {
    const where: Prisma.EmailDeliveryWhereInput = status ? { status } : {};
    const [total, items, counts] = await Promise.all([
      tx.emailDelivery.count({ where }),
      tx.emailDelivery.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: range.skip,
        take: range.pageSize,
        select: {
          id: true,
          templateKey: true,
          recipientMask: true,
          status: true,
          attempts: true,
          nextRetryAt: true,
          lastErrorCode: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      tx.emailDelivery.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    return {
      ...toPage(items, total, range),
      counts: Object.fromEntries(
        counts.map((item) => [item.status, item._count._all]),
      ) as Partial<Record<(typeof deliveryStatuses)[number], number>>,
    };
  });
}

const supportStatuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"] as const;

/** ADMIN-029: hộp thư hỗ trợ, chỉ dữ liệu người dùng đã gửi cho Admin. */
export async function listSupportRequests(
  actor: M01Actor,
  input: PageInput & { status?: string } = {},
) {
  requireAdmin(actor);
  const range = paging(input);
  const status = oneOf(input.status, supportStatuses);
  return actorTransaction(actor, async (tx) => {
    const where: Prisma.SupportRequestWhereInput = status ? { status } : {};
    const [total, items] = await Promise.all([
      tx.supportRequest.count({ where }),
      tx.supportRequest.findMany({
        where,
        orderBy: [{ status: "asc" }, { createdAt: "desc" }],
        skip: range.skip,
        take: range.pageSize,
        select: {
          id: true,
          subject: true,
          content: true,
          status: true,
          createdAt: true,
          resolvedAt: true,
          requester: {
            select: { id: true, name: true, email: true, role: true },
          },
          attachments: {
            select: {
              mediaAssetId: true,
              mediaAsset: { select: { status: true, originalName: true } },
            },
          },
        },
      }),
    ]);
    return toPage(items, total, range);
  });
}

export async function updateSupportRequestStatus(
  actor: M01Actor,
  input: { requestId: string; status: string },
  now = new Date(),
) {
  requireAdmin(actor);
  const status = oneOf(input.status, supportStatuses);
  if (!status) throw new DomainError("INVALID_STATUS", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const current = await tx.supportRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, status: true },
    });
    if (!current)
      throw new DomainError("SUPPORT_REQUEST_NOT_FOUND", undefined, 404);
    const resolved = status === "RESOLVED" || status === "CLOSED";
    const updated = await tx.supportRequest.update({
      where: { id: current.id },
      data: {
        status,
        assignedToId: actor.id,
        resolvedAt: resolved ? now : null,
      },
      select: { id: true, status: true },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "support.request.status-changed",
      targetType: "SupportRequest",
      targetId: current.id,
      before: { status: current.status },
      after: { status },
      requestId: actor.requestId,
    });
    return updated;
  });
}

/** ADMIN-025: Admin xem cả thông báo đã lên lịch và đã hết hạn. */
export async function listAllAnnouncements(actor: M01Actor) {
  requireAdmin(actor);
  return actorTransaction(actor, (tx) =>
    tx.systemAnnouncement.findMany({
      orderBy: { startsAt: "desc" },
      take: 50,
      select: {
        id: true,
        audience: true,
        content: true,
        startsAt: true,
        expiresAt: true,
        createdAt: true,
      },
    }),
  );
}

export async function expireSystemAnnouncement(
  actor: M01Actor,
  announcementId: string,
  now = new Date(),
) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const current = await tx.systemAnnouncement.findUnique({
      where: { id: announcementId },
    });
    if (!current || current.expiresAt <= now)
      throw new DomainError("ANNOUNCEMENT_NOT_ACTIVE", undefined, 409);
    const updated = await tx.systemAnnouncement.update({
      where: { id: current.id },
      data: {
        expiresAt: now,
        startsAt: current.startsAt > now ? now : current.startsAt,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "system.announcement.expired",
      targetType: "SystemAnnouncement",
      targetId: current.id,
      before: { expiresAt: current.expiresAt.toISOString() },
      after: { expiresAt: now.toISOString() },
      requestId: actor.requestId,
    });
    return updated;
  });
}

/**
 * ADMIN-013: Admin chỉ kích hoạt việc gửi link đặt lại mật khẩu. Hàm này kiểm
 * tra mục tiêu và ghi audit; route gọi Better Auth để gửi email.
 */
export async function prepareAdminPasswordReset(
  actor: M01Actor,
  input: { userId: string; reason: string },
) {
  requireAdmin(actor);
  const reason = input.reason.trim();
  if (reason.length < 3)
    throw new DomainError("REASON_REQUIRED", undefined, 400);
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: input.userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (
      !user ||
      user.role === "ADMIN" ||
      user.status === "DELETED" ||
      user.status === "PENDING_ACTIVATION"
    )
      throw new DomainError("PASSWORD_RESET_NOT_ALLOWED", undefined, 409);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "account.password-reset.sent",
      targetType: "User",
      targetId: user.id,
      reason,
      requestId: actor.requestId,
    });
    return { email: user.email };
  });
}

/** Hồ sơ yêu cầu đổi vai trò gần nhất để Admin theo dõi (ADMIN-014). */
export async function listRoleChangeRequests(
  actor: M01Actor,
  userIds: string[],
) {
  requireAdmin(actor);
  if (!userIds.length) return [];
  return actorTransaction(actor, (tx) =>
    tx.roleChangeRequest.findMany({
      where: { userId: { in: userIds } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        fromRole: true,
        toRole: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    }),
  );
}

/**
 * Email có link chứa token một lần. Token chỉ lưu dạng băm và link cũ có thể đã
 * bị phiên bản mới vô hiệu, nên không gửi lại nguyên văn: Admin phải tạo link
 * mới (vd. gửi lại lời mời).
 */
export const EMAIL_TEMPLATES_WITH_TOKEN = [
  "identity.teacher.activation.requested",
  "identity.admin.activation.requested",
  "identity.role-change.consent.requested",
] as const;

export function canResendEmail(item: { templateKey: string; status: string }) {
  return (
    (item.status === "FAILED_RETRYABLE" || item.status === "FAILED_FINAL") &&
    !(EMAIL_TEMPLATES_WITH_TOKEN as readonly string[]).includes(
      item.templateKey,
    )
  );
}

/** ADMIN-023: đưa một email lỗi vào hàng đợi gửi lại qua outbox (SQ-08). */
export async function resendEmailDelivery(actor: M01Actor, deliveryId: string) {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const delivery = await tx.emailDelivery.findUnique({
      where: { id: deliveryId },
      select: {
        id: true,
        templateKey: true,
        status: true,
        outboxEventId: true,
      },
    });
    if (!delivery) throw new DomainError("NOT_FOUND", undefined, 404);
    if (
      (EMAIL_TEMPLATES_WITH_TOKEN as readonly string[]).includes(
        delivery.templateKey,
      )
    )
      throw new DomainError("EMAIL_RESEND_NEEDS_NEW_LINK", undefined, 409);
    const marked = await tx.emailDelivery.updateMany({
      where: {
        id: delivery.id,
        status: { in: ["FAILED_RETRYABLE", "FAILED_FINAL"] },
      },
      data: { status: "PENDING", nextRetryAt: null },
    });
    if (marked.count === 0)
      throw new DomainError("EMAIL_NOT_RESENDABLE", undefined, 409);
    const requeued = await tx.outboxEvent.updateMany({
      where: { id: delivery.outboxEventId },
      data: { publishedAt: null, lastError: null },
    });
    if (requeued.count === 0)
      throw new DomainError("EMAIL_SOURCE_MISSING", undefined, 409);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "email.delivery.resent",
      targetType: "EmailDelivery",
      targetId: delivery.id,
      before: { status: delivery.status },
      after: { status: "PENDING" },
      requestId: actor.requestId,
    });
    return { id: delivery.id, status: "PENDING" as const };
  });
}
