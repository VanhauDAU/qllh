/**
 * Giáo viên cấp tài khoản Student với mật khẩu tạm và đưa vào lớp ngay
 * (ADR 0009, thiết kế M02 8.11). Duyệt đơn dùng chung `admitInLock` (Q18).
 *
 * Mật khẩu tạm được sinh và băm ở adapter (Better Auth) trước transaction;
 * service chỉ nhận cặp {password, hash}. Bản mã AES-GCM nằm ở
 * `StudentCredentialIssue` tới khi học viên đổi mật khẩu, bị cấp lại hoặc hết
 * hạn. Outbox/audit không bao giờ chứa mật khẩu.
 */
import {
  actorTransaction,
  db,
  m02ContextTransaction,
  type Prisma,
} from "@qllh/database";
import {
  credentialReissueSchema,
  DomainError,
  studentProvisionSchema,
  type BulkOutcome,
} from "@qllh/domain";
import { addSeconds, createId, writeAudit } from "../../m01/shared";
import { teacherTransaction, type M02Actor } from "../shared/context";
import { withCapacityLock, type CapacityLock } from "../shared/coordinator";
import { decryptField, encryptField } from "../shared/crypto";
import { m02Error } from "../shared/errors";
import { M02_EVENTS } from "../shared/events";
import { enrollInLock } from "./acceptance";
import { ownedClass, record, toCsv } from "./common";
import {
  bulkOutcome,
  expireStale,
  issueInLock,
  withSavepoint,
  type IssueInput,
} from "./invitations";

/** Mật khẩu tạm hết hạn sau 7 ngày (ADR 0009). */
export const STUDENT_CREDENTIAL_TTL_SECONDS = 7 * 24 * 60 * 60;

export type PreparedCredential = { password: string; hash: string };

type Meta = { actorId: string; requestId: string };

/** Tên mặc định khi giáo viên chỉ nhập email: phần trước `@`. */
export function defaultNameFromEmail(email: string) {
  const local = email.split("@")[0] ?? email;
  return local.slice(0, 100) || email.slice(0, 100);
}

async function teacherDefaults(tx: Prisma.TransactionClient, actorId: string) {
  const profile = await tx.userProfile.findUnique({
    where: { userId: actorId },
    select: { locale: true, timezone: true },
  });
  return {
    locale: profile?.locale ?? "vi",
    timezone: profile?.timezone ?? "Asia/Ho_Chi_Minh",
  };
}

/**
 * Tạo User Student + credential + hồ sơ trong transaction hiện tại. Hồ sơ có
 * RLS theo `app.user_id`, nên đặt tạm sang người mới rồi trả lại actor.
 */
async function createStudentAccount(
  tx: Prisma.TransactionClient,
  input: {
    email: string;
    name: string;
    phoneE164?: string | null;
    hash: string;
    locale: string;
    timezone: string;
    restoreUserId: string;
  },
) {
  const userId = createId();
  await tx.user.create({
    data: {
      id: userId,
      name: input.name,
      email: input.email,
      emailVerified: true,
      phoneE164: input.phoneE164 ?? null,
      role: "STUDENT",
      status: "ACTIVE",
      mustChangePassword: true,
    },
  });
  await tx.account.create({
    data: {
      id: createId(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: input.hash,
    },
  });
  await tx.$executeRaw`SELECT set_config('app.user_id', ${userId}, true)`;
  await tx.userProfile.create({
    data: { userId, locale: input.locale, timezone: input.timezone },
  });
  await tx.$executeRaw`SELECT set_config('app.user_id', ${input.restoreUserId}, true)`;
  return userId;
}

async function storeCredential(
  tx: Prisma.TransactionClient,
  input: {
    workspaceId: string;
    classId: string | null;
    invitationId: string | null;
    userId: string;
    password: string;
    sendEmail: boolean;
    now: Date;
  },
  meta: Meta,
) {
  const sealed = encryptField(input.password);
  const issue = await tx.studentCredentialIssue.create({
    data: {
      workspaceId: input.workspaceId,
      classId: input.classId,
      invitationId: input.invitationId,
      userId: input.userId,
      issuedById: meta.actorId,
      passwordCipher: sealed.cipher,
      keyVersion: sealed.keyVersion,
      emailRequested: input.sendEmail,
      issuedAt: input.now,
      expiresAt: addSeconds(input.now, STUDENT_CREDENTIAL_TTL_SECONDS),
    },
  });
  await record(tx, {
    event: M02_EVENTS.studentCredentialIssued,
    actorId: meta.actorId,
    workspaceId: input.workspaceId,
    targetType: "User",
    targetId: input.userId,
    requestId: meta.requestId,
    dedupeKey: `${M02_EVENTS.studentCredentialIssued}:${issue.id}`,
    after: {
      issueId: issue.id,
      classId: input.classId,
      email: input.sendEmail,
    },
    payload: input.sendEmail ? { issueId: issue.id } : undefined,
  });
  return issue;
}

export type AdmitResult = {
  outcome: Extract<
    BulkOutcome,
    "ADDED" | "CREATED" | "CREATED_PENDING" | "ISSUED"
  >;
  invitationId: string;
  code: string;
  expiresAt: Date;
  userId?: string;
  /** Chỉ có khi vừa cấp tài khoản mới; trả về cho giáo viên ngay một lần. */
  password?: string;
  credentialExpiresAt?: Date;
  /** Lý do chưa vào lớp (CREATED_PENDING/ISSUED). */
  pendingReason?: string;
};

/**
 * Phát hành lời mời rồi ghi danh ngay (8.7b) cho một người, cấp tài khoản
 * mới nếu email chưa có và có sẵn credential. Ném lỗi nếu không phát hành
 * được (gọi trong savepoint khi là một dòng của lô). Không có credential thì
 * email mới chỉ nhận lời mời như trước (`ISSUED`).
 */
export async function admitInLock(
  tx: Prisma.TransactionClient,
  lock: CapacityLock,
  input: {
    issue: IssueInput;
    name?: string | null;
    phoneE164?: string | null;
    locale?: string | null;
    credential?: PreparedCredential;
    sendEmail: boolean;
    savepoint: string;
  },
  meta: Meta,
): Promise<AdmitResult> {
  const email = input.issue.email.trim().toLowerCase();
  const existing = await tx.user.findUnique({
    where: { email },
    select: { id: true, role: true },
  });
  if (existing && existing.role !== "STUDENT")
    throw m02Error("ROLE_NOT_ELIGIBLE");
  let userId = existing?.id;
  let created = false;
  if (!existing && input.credential) {
    const defaults = await teacherDefaults(tx, meta.actorId);
    userId = await createStudentAccount(tx, {
      email,
      name: input.name?.trim() || defaultNameFromEmail(email),
      phoneE164: input.phoneE164,
      hash: input.credential.hash,
      locale: input.locale ?? defaults.locale,
      timezone: defaults.timezone,
      restoreUserId: meta.actorId,
    });
    created = true;
  }
  const issued = await issueInLock(tx, lock, input.issue, meta);
  let pendingReason: string | undefined;
  if (userId) {
    try {
      await withSavepoint(tx, `${input.savepoint}_enrol`, () =>
        enrollInLock(tx, lock, {
          invitationId: issued.invitationId,
          userId: userId!,
          actorId: meta.actorId,
          requestId: meta.requestId,
          addedBy: meta.actorId,
        }),
      );
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      pendingReason = error.code;
    }
  } else pendingReason = "ACCOUNT_REQUIRED";

  const base = {
    invitationId: issued.invitationId,
    code: issued.code,
    expiresAt: issued.expiresAt,
    userId,
  };
  if (!created)
    return pendingReason
      ? { ...base, outcome: "ISSUED", pendingReason }
      : { ...base, outcome: "ADDED" };
  const issue = await storeCredential(
    tx,
    {
      workspaceId: lock.workspace.id,
      classId: input.issue.classId,
      invitationId: issued.invitationId,
      userId: userId!,
      password: input.credential!.password,
      sendEmail: input.sendEmail,
      now: lock.now,
    },
    meta,
  );
  return {
    ...base,
    outcome: pendingReason ? "CREATED_PENDING" : "CREATED",
    password: input.credential!.password,
    credentialExpiresAt: issue.expiresAt,
    pendingReason,
  };
}

export type ProvisionRow = {
  email: string;
  name: string;
  outcome: BulkOutcome;
  code?: string;
  password?: string;
  credentialExpiresAt?: string;
  pendingReason?: string;
};

/**
 * Cấp tài khoản + thêm vào lớp ≤20 email (8.11). `credentials` phải có ít
 * nhất bằng số email; email đã có tài khoản không tiêu credential.
 */
export async function provisionStudentsToClass(
  actor: M02Actor,
  classId: string,
  rawInput: unknown,
  credentials: PreparedCredential[],
) {
  const input = studentProvisionSchema.parse(rawInput);
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      return withCapacityLock(
        tx,
        { workspaceId, classIds: [classId] },
        async (lock) => {
          await expireStale(tx, lock, actor.requestId);
          const pool = [...credentials];
          const results: ProvisionRow[] = [];
          const seen = new Set<string>();
          for (const [index, recipient] of input.recipients.entries()) {
            const name =
              recipient.name?.trim() || defaultNameFromEmail(recipient.email);
            if (seen.has(recipient.email)) {
              results.push({
                email: recipient.email,
                name,
                outcome: "INVITATION_PENDING_EXISTS",
              });
              continue;
            }
            seen.add(recipient.email);
            const credential = pool[0];
            try {
              const admitted = await withSavepoint(
                tx,
                `provision_${index}`,
                () =>
                  admitInLock(
                    tx,
                    lock,
                    {
                      issue: {
                        classId,
                        email: recipient.email,
                        name,
                        feeOverride: input.feeOverride,
                        feeReason: input.feeReason,
                        feeChoice: input.feeChoice,
                        waitlistBypassReason: input.waitlistBypassReason,
                      },
                      name,
                      credential,
                      sendEmail: input.sendEmail,
                      savepoint: `provision_${index}`,
                    },
                    { actorId: actor.id, requestId: actor.requestId },
                  ),
              );
              if (admitted.password) pool.shift();
              results.push({
                email: recipient.email,
                name,
                outcome: admitted.outcome,
                code: admitted.code,
                password: admitted.password,
                credentialExpiresAt:
                  admitted.credentialExpiresAt?.toISOString(),
                pendingReason: admitted.pendingReason,
              });
            } catch (error) {
              if (input.recipients.length === 1) throw error;
              results.push({
                email: recipient.email,
                name,
                outcome:
                  error instanceof DomainError &&
                  error.code === "ROLE_NOT_ELIGIBLE"
                    ? "ROLE_NOT_ELIGIBLE"
                    : bulkOutcome(error),
              });
            }
          }
          return { results };
        },
      );
    },
  );
}

// ---------------------------------------------------------------------------
// Danh sách, xuất, cấp lại
// ---------------------------------------------------------------------------

export type CredentialState = "ACTIVE" | "CHANGED" | "EXPIRED" | "REVOKED";

export type ClassCredentialRow = {
  userId: string;
  studentCode: string | null;
  name: string;
  email: string;
  state: CredentialState;
  password: string | null;
  issuedAt: string;
  expiresAt: string;
  /** Học viên chưa đổi mật khẩu: giáo viên có thể cấp lại. */
  reissuable: boolean;
};

function credentialState(
  issue: { consumedAt: Date | null; revokedAt: Date | null; expiresAt: Date },
  mustChangePassword: boolean,
  now: Date,
): CredentialState {
  if (issue.consumedAt || !mustChangePassword) return "CHANGED";
  if (issue.revokedAt) return "REVOKED";
  if (issue.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}

async function classCredentialRows(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  classId: string,
) {
  const issues = await tx.studentCredentialIssue.findMany({
    where: { workspaceId, classId },
    orderBy: { issuedAt: "desc" },
    include: {
      user: {
        select: {
          name: true,
          email: true,
          mustChangePassword: true,
          workspaceStudents: {
            where: { workspaceId },
            select: { code: true },
          },
        },
      },
    },
  });
  const [{ now }] = await tx.$queryRaw<
    Array<{ now: Date }>
  >`SELECT now() AS now`;
  const latest = new Map<string, (typeof issues)[number]>();
  for (const issue of issues)
    if (!latest.has(issue.userId)) latest.set(issue.userId, issue);
  return [...latest.values()]
    .map((issue): ClassCredentialRow => {
      const state = credentialState(issue, issue.user.mustChangePassword, now);
      return {
        userId: issue.userId,
        studentCode: issue.user.workspaceStudents[0]?.code ?? null,
        name: issue.user.name,
        email: issue.user.email,
        state,
        password:
          state === "ACTIVE" && issue.passwordCipher
            ? decryptField(issue.passwordCipher)
            : null,
        issuedAt: issue.issuedAt.toISOString(),
        expiresAt: issue.expiresAt.toISOString(),
        reissuable: issue.user.mustChangePassword,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

/** Tài khoản do giáo viên cấp của một lớp, kèm mật khẩu tạm còn hiệu lực. */
export async function listClassCredentials(actor: M02Actor, classId: string) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await ownedClass(tx, workspaceId, classId);
      const rows = await classCredentialRows(tx, workspaceId, classId);
      if (rows.some((row) => row.password))
        await writeAudit(tx, {
          actorId: actor.id,
          action: M02_EVENTS.studentCredentialsViewed,
          targetType: "Classroom",
          targetId: classId,
          workspaceId,
          requestId: actor.requestId,
          after: { count: rows.filter((row) => row.password).length },
        });
      return {
        classId,
        className: classroom.name,
        classCode: classroom.code,
        rows,
      };
    },
  );
}

const STATE_LABEL: Record<CredentialState, string> = {
  ACTIVE: "Chưa đổi / 未修改",
  CHANGED: "Đã đổi mật khẩu / 已修改",
  EXPIRED: "Hết hạn / 已过期",
  REVOKED: "Đã thu hồi / 已撤销",
};

/** CSV tài khoản của lớp (UTF-8 BOM, CRLF, chặn ô công thức — Q09). */
export function classCredentialsCsv(
  rows: ClassCredentialRow[],
  loginUrl: string,
) {
  return toCsv([
    [
      "Mã HV / 学员编号",
      "Họ tên / 姓名",
      "Email đăng nhập / 登录邮箱",
      "Mật khẩu tạm / 临时密码",
      "Trạng thái / 状态",
      "Hạn dùng / 有效期至",
      "Đăng nhập / 登录",
    ],
    ...rows.map((row) => [
      row.studentCode ?? "",
      row.name,
      row.email,
      row.password ?? "",
      STATE_LABEL[row.state],
      row.state === "ACTIVE"
        ? row.expiresAt.replace("T", " ").slice(0, 16)
        : "",
      loginUrl,
    ]),
  ]);
}

export async function exportClassCredentialsCsv(
  actor: M02Actor,
  classId: string,
  loginUrl: string,
) {
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const classroom = await ownedClass(tx, workspaceId, classId);
      const rows = await classCredentialRows(tx, workspaceId, classId);
      await writeAudit(tx, {
        actorId: actor.id,
        action: M02_EVENTS.studentCredentialsExported,
        targetType: "Classroom",
        targetId: classId,
        workspaceId,
        requestId: actor.requestId,
        after: { count: rows.length },
      });
      return {
        filename: `tai-khoan-${classroom.code ?? classId}.csv`,
        csv: classCredentialsCsv(rows, loginUrl),
      };
    },
  );
}

/**
 * Cấp lại mật khẩu tạm cho học viên chưa đổi mật khẩu (thu hồi bản cũ, đăng
 * xuất mọi phiên). Học viên đã đổi thì dùng luồng gửi link đặt lại.
 */
export async function reissueStudentCredential(
  actor: M02Actor,
  classId: string,
  userId: string,
  rawInput: unknown,
  credential: PreparedCredential,
) {
  const input = credentialReissueSchema.parse(rawInput ?? {});
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      await ownedClass(tx, workspaceId, classId);
      const member = await tx.membership.findFirst({
        where: { workspaceId, classId, student: { userId } },
        select: { id: true },
      });
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { role: true, status: true, mustChangePassword: true },
      });
      if (
        !member ||
        !user ||
        user.role !== "STUDENT" ||
        user.status !== "ACTIVE" ||
        !user.mustChangePassword
      )
        throw m02Error("CREDENTIAL_NOT_REISSUABLE");
      const [{ now }] = await tx.$queryRaw<
        Array<{ now: Date }>
      >`SELECT now() AS now`;
      await tx.studentCredentialIssue.updateMany({
        where: { workspaceId, userId, consumedAt: null, revokedAt: null },
        data: { revokedAt: now, passwordCipher: null },
      });
      await tx.account.updateMany({
        where: { userId, providerId: "credential" },
        data: { password: credential.hash },
      });
      await tx.user.update({
        where: { id: userId },
        data: { credentialVersion: { increment: 1 } },
      });
      await tx.session.deleteMany({ where: { userId } });
      try {
        const issue = await storeCredential(
          tx,
          {
            workspaceId,
            classId,
            invitationId: null,
            userId,
            password: credential.password,
            sendEmail: input.sendEmail,
            now,
          },
          { actorId: actor.id, requestId: actor.requestId },
        );
        return {
          userId,
          password: credential.password,
          expiresAt: issue.expiresAt.toISOString(),
        };
      } catch (error) {
        // Mật khẩu tạm còn hiệu lực ở workspace khác: không thu hồi thay được.
        if ((error as { code?: string }).code === "P2002")
          throw m02Error("CREDENTIAL_NOT_REISSUABLE");
        throw error;
      }
    },
  );
}

// ---------------------------------------------------------------------------
// Email và dọn dẹp
// ---------------------------------------------------------------------------

/**
 * Mật khẩu tạm cho job email, chỉ giải mã lúc gửi. null nếu bản ghi đã dùng,
 * bị thu hồi, hết hạn hoặc học viên đã đổi mật khẩu.
 */
export async function studentCredentialSecret(
  workspaceId: string,
  issueId: string,
  requestId: string,
) {
  return m02ContextTransaction(
    { role: "SYSTEM", workspaceId, requestId },
    async (tx) => {
      const issue = await tx.studentCredentialIssue.findUnique({
        where: { id: issueId },
        include: { user: { select: { mustChangePassword: true } } },
      });
      if (
        !issue?.passwordCipher ||
        issue.consumedAt ||
        issue.revokedAt ||
        !issue.user.mustChangePassword ||
        issue.expiresAt <= new Date()
      )
        return null;
      return decryptField(issue.passwordCipher);
    },
  );
}

/** Sweeper: xóa bản mã mật khẩu tạm đã hết hạn ở mọi workspace. */
export async function purgeExpiredStudentCredentials() {
  const [row] = await db.$queryRaw<
    Array<{ count: number }>
  >`SELECT m02_purge_expired_student_credentials() AS count`;
  return Number(row?.count ?? 0);
}

/** Xóa bản mã của học viên sau khi họ tự đặt mật khẩu (đặt lại qua email…). */
export async function consumeStudentCredentials(
  client: Prisma.TransactionClient | typeof db,
  userId: string,
) {
  await client.$queryRaw`SELECT m02_consume_student_credentials(${userId})`;
}

// ---------------------------------------------------------------------------
// Đăng nhập lần đầu
// ---------------------------------------------------------------------------

/** Trạng thái màn đăng nhập lần đầu của chính học viên. */
export async function getFirstLoginState(actor: M02Actor) {
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: {
        name: true,
        email: true,
        phoneE164: true,
        mustChangePassword: true,
        profile: {
          select: { chineseName: true, locale: true, timezone: true },
        },
      },
    });
    if (!user) throw new DomainError("UNAUTHENTICATED", undefined, 401);
    return {
      required: user.mustChangePassword,
      name: user.name,
      email: user.email,
      phoneE164: user.phoneE164,
      chineseName: user.profile?.chineseName ?? null,
      locale: user.profile?.locale ?? "vi",
      timezone: user.profile?.timezone ?? "Asia/Ho_Chi_Minh",
    };
  });
}

/**
 * Hoàn tất đăng nhập lần đầu: mật khẩu mới (băm ở adapter), hồ sơ, tắt cờ,
 * xóa bản mã mật khẩu tạm và thu hồi các phiên khác (giữ phiên hiện tại).
 */
export async function completeStudentFirstLogin(
  actor: M02Actor,
  input: {
    passwordHash: string;
    name: string;
    chineseName?: string | null;
    phoneE164: string;
    locale: string;
    timezone: string;
    currentSessionId: string;
  },
) {
  return actorTransaction(actor, async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: actor.id },
      select: { role: true, mustChangePassword: true },
    });
    if (!user || user.role !== "STUDENT")
      throw new DomainError("FORBIDDEN", undefined, 403);
    if (!user.mustChangePassword)
      throw new DomainError("STATE_CHANGED", undefined, 409);
    await tx.account.updateMany({
      where: { userId: actor.id, providerId: "credential" },
      data: { password: input.passwordHash },
    });
    await tx.user.update({
      where: { id: actor.id },
      data: {
        name: input.name,
        phoneE164: input.phoneE164,
        mustChangePassword: false,
      },
    });
    await tx.userProfile.upsert({
      where: { userId: actor.id },
      create: {
        userId: actor.id,
        chineseName: input.chineseName ?? null,
        locale: input.locale,
        timezone: input.timezone,
      },
      update: {
        chineseName: input.chineseName ?? null,
        locale: input.locale,
        timezone: input.timezone,
      },
    });
    await consumeStudentCredentials(tx, actor.id);
    await tx.session.deleteMany({
      where: { userId: actor.id, id: { not: input.currentSessionId } },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: M02_EVENTS.studentFirstLoginCompleted,
      targetType: "User",
      targetId: actor.id,
      requestId: actor.requestId,
    });
    return { ok: true };
  });
}
