/**
 * Module `integrations/google` (GM-D09, thiết kế mục 4): kết nối Google theo
 * workspace, tách khỏi đăng nhập (GM-D01). Module lớp/buổi gọi qua
 * `createMeetSpace`; không có API server riêng.
 *
 * Bảo mật (mục 10): chỉ lưu refresh token đã mã hóa `encryptField`; access
 * token chỉ nằm trong bộ nhớ tiến trình theo `workspaceId + connectionVersion`.
 * Token, `code`, link họp không đi vào log/audit/outbox/DTO.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  actorTransaction,
  systemTransaction,
  type Prisma,
} from "@qllh/database";
import {
  DomainError,
  GOOGLE_MEET_SCOPE,
  INTEGRATION_MEET_PER_HOUR_BOUNDS,
  INTEGRATION_SETTING_DEFAULTS,
  integrationConnectSchema,
} from "@qllh/domain";
import {
  requireAdmin,
  writeAudit,
  writeOutbox,
  type M01Actor,
} from "../../m01/shared";
import {
  dbNow,
  decryptField,
  encryptField,
  teacherTransaction,
  type M02Actor,
} from "../../m02/shared";
import {
  authorizeUrl,
  createSpace,
  exchangeCode,
  googleConfig,
  googleError,
  pkcePair,
  refreshAccessToken,
  revokeToken,
  type MeetSpace,
} from "./client";

export const INTEGRATION_EVENTS = {
  connected: "integration.google.connected",
  accountChanged: "integration.google.account_changed",
  disconnected: "integration.google.disconnected",
  needsReconnect: "integration.google.needs_reconnect",
  meetLinkCreated: "integration.meet_link.created",
  meetSpaceOrphaned: "integration.meet_space.orphaned",
} as const;

const PROVIDER = "GOOGLE" as const;
const STATE_TTL_MS = 10 * 60_000;
type Tx = Prisma.TransactionClient;

// ---------------------------------------------------------------------------
// Cấu hình và cờ
// ---------------------------------------------------------------------------

async function readIntegrationSettings(tx: Tx) {
  const rows = await tx.systemSettingOverride.findMany({
    where: {
      key: {
        in: [
          "integrations.google_meet_enabled",
          "integrations.meet_create_per_hour",
        ],
      },
      scope: "SYSTEM",
    },
    select: { key: true, value: true },
  });
  const value = (key: string) => rows.find((row) => row.key === key)?.value;
  const enabledRaw = value("integrations.google_meet_enabled");
  const perHourRaw = Number(
    value("integrations.meet_create_per_hour") ??
      INTEGRATION_SETTING_DEFAULTS["integrations.meet_create_per_hour"],
  );
  const [min, max] = INTEGRATION_MEET_PER_HOUR_BOUNDS;
  return {
    enabled:
      enabledRaw === true ||
      enabledRaw === "true" ||
      (enabledRaw === undefined &&
        INTEGRATION_SETTING_DEFAULTS["integrations.google_meet_enabled"]),
    perHour: Number.isInteger(perHourRaw)
      ? Math.min(max, Math.max(min, perHourRaw))
      : INTEGRATION_SETTING_DEFAULTS["integrations.meet_create_per_hour"],
  };
}

/** Cờ tắt hoặc thiếu env → tính năng ẩn (mục 11); nhập link tay vẫn chạy. */
async function requireAvailable(tx: Tx) {
  const config = googleConfig();
  if (!config)
    throw googleError("GOOGLE_NOT_CONFIGURED", 409, { reason: "ENV" });
  const settings = await readIntegrationSettings(tx);
  if (!settings.enabled)
    throw googleError("GOOGLE_NOT_CONFIGURED", 409, { reason: "DISABLED" });
  return { config, settings };
}

// ---------------------------------------------------------------------------
// Trạng thái
// ---------------------------------------------------------------------------

export type GoogleIntegrationStatus = {
  /** Tính năng bật (cờ Admin) và máy chủ đủ env. */
  available: boolean;
  unavailableReason: "ENV" | "DISABLED" | null;
  connected: boolean;
  status: "ACTIVE" | "NEEDS_RECONNECT" | null;
  email: string | null;
  connectedAt: Date | null;
  /** Email kết nối khác email đăng nhập QLLH (nhắc vào Meet đúng tài khoản). */
  differsFromLogin: boolean;
  scopes: string[];
  lastErrorCode: string | null;
};

async function statusIn(
  tx: Tx,
  actor: M02Actor,
  workspaceId: string,
): Promise<GoogleIntegrationStatus> {
  const settings = await readIntegrationSettings(tx);
  const configured = googleConfig() !== null;
  const row = await tx.workspaceIntegration.findFirst({
    where: { workspaceId, provider: PROVIDER },
    select: {
      status: true,
      externalEmail: true,
      connectedAt: true,
      grantedScopes: true,
      lastErrorCode: true,
    },
  });
  const login = await tx.user.findUnique({
    where: { id: actor.id },
    select: { email: true },
  });
  return {
    available: configured && settings.enabled,
    unavailableReason: !configured
      ? "ENV"
      : settings.enabled
        ? null
        : "DISABLED",
    connected: row?.status === "ACTIVE",
    status: row?.status ?? null,
    email: row?.externalEmail ?? null,
    connectedAt: row?.connectedAt ?? null,
    differsFromLogin:
      !!row &&
      !!login &&
      row.externalEmail.toLowerCase() !== login.email.toLowerCase(),
    scopes: row?.grantedScopes ?? [],
    lastErrorCode: row?.lastErrorCode ?? null,
  };
}

/** `GET /api/integrations/google` — DTO không có token. */
export async function getGoogleIntegrationStatus(actor: M02Actor) {
  return teacherTransaction(actor, { write: false }, ({ tx, workspaceId }) =>
    statusIn(tx, actor, workspaceId),
  );
}

// ---------------------------------------------------------------------------
// Kết nối (SQ-GM-01)
// ---------------------------------------------------------------------------

/** `POST /connect` → URL tới Google kèm `state` (32 byte) và PKCE S256. */
export async function startGoogleConnect(actor: M02Actor, rawInput: unknown) {
  const input = integrationConnectSchema.parse(rawInput ?? {});
  return teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const { config } = await requireAvailable(tx);
      const now = await dbNow(tx);
      const state = randomBytes(32).toString("base64url");
      const pkce = pkcePair();
      const verifier = encryptField(pkce.verifier);
      await tx.oAuthConnectState.create({
        data: {
          id: state,
          userId: actor.id,
          workspaceId,
          provider: PROVIDER,
          codeVerifierCipher: verifier.cipher as Uint8Array<ArrayBuffer>,
          codeVerifierKeyVer: verifier.keyVersion,
          // Trang callback cần biết là cửa sổ bật lên hay chuyển trang.
          returnTo: input.popup
            ? withPopupMarker(input.returnTo)
            : input.returnTo,
          createdAt: now,
          expiresAt: new Date(now.getTime() + STATE_TTL_MS),
        },
      });
      return {
        authorizeUrl: authorizeUrl(config, {
          state,
          challenge: pkce.challenge,
        }),
      };
    },
  );
}

const POPUP_MARKER = "#qllh-popup";
function withPopupMarker(returnTo: string) {
  const base = returnTo.split("#")[0]!;
  return `${base}${POPUP_MARKER}`.slice(0, 300);
}
function splitReturnTo(value: string) {
  const popup = value.endsWith(POPUP_MARKER);
  return {
    popup,
    returnTo: popup ? value.slice(0, -POPUP_MARKER.length) : value,
  };
}

const callbackSchema = z.object({
  state: z.string().min(1).max(64),
  code: z.string().min(1).max(2048).optional(),
  error: z.string().max(200).optional(),
});

export type CompleteConnectResult = {
  returnTo: string;
  popup: boolean;
  /** Mã lỗi để trang đích hiển thị; null khi thành công. */
  error: string | null;
};

/**
 * Callback Google. `state` phải đúng người dùng + workspace (RLS), chưa dùng,
 * chưa hết hạn; đánh dấu đã dùng ngay cả khi các bước sau thất bại.
 * Lỗi trước khi xác định được `returnTo` thì ném DomainError.
 */
export async function completeGoogleConnect(
  actor: M02Actor,
  rawInput: unknown,
): Promise<CompleteConnectResult> {
  const parsed = callbackSchema.safeParse(rawInput);
  if (!parsed.success) throw googleError("GOOGLE_STATE_INVALID", 400);
  const input = parsed.data;
  const claimed = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx, workspaceId }) => {
      const now = await dbNow(tx);
      const row = await tx.oAuthConnectState.findFirst({
        where: { id: input.state, userId: actor.id, workspaceId },
      });
      if (!row || row.consumedAt || row.expiresAt.getTime() <= now.getTime())
        throw googleError("GOOGLE_STATE_INVALID", 400);
      const consumed = await tx.oAuthConnectState.updateMany({
        where: { id: row.id, consumedAt: null },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) throw googleError("GOOGLE_STATE_INVALID", 400);
      return {
        workspaceId,
        verifier: decryptField(row.codeVerifierCipher),
        ...splitReturnTo(row.returnTo),
      };
    },
  );
  const fail = (code: string): CompleteConnectResult => ({
    returnTo: claimed.returnTo,
    popup: claimed.popup,
    error: code,
  });
  if (input.error || !input.code)
    return fail(
      input.error === "access_denied"
        ? "GOOGLE_CONNECT_CANCELLED"
        : "GOOGLE_CONNECT_FAILED",
    );
  const config = googleConfig();
  if (!config) return fail("GOOGLE_NOT_CONFIGURED");

  let tokens: Awaited<ReturnType<typeof exchangeCode>>;
  try {
    tokens = await exchangeCode(config, {
      code: input.code,
      verifier: claimed.verifier,
    });
  } catch (error) {
    return fail(
      error instanceof DomainError ? error.code : "GOOGLE_CONNECT_FAILED",
    );
  }
  // Bỏ chọn quyền Meet trên màn đồng ý: không lưu, thu hồi token vừa nhận.
  if (!tokens.scopes.includes(GOOGLE_MEET_SCOPE)) {
    await revokeToken(tokens.refreshToken);
    return fail("GOOGLE_SCOPE_MISSING");
  }

  let previous: { token: string | null; subject: string } | null = null;
  try {
    previous = await teacherTransaction(
      actor,
      { write: true },
      async ({ tx, workspaceId }) => {
        await requireAvailable(tx);
        const existing = await tx.workspaceIntegration.findFirst({
          where: { workspaceId, provider: PROVIDER },
        });
        const cipher = encryptField(tokens.refreshToken);
        const now = await dbNow(tx);
        const data = {
          status: "ACTIVE" as const,
          externalSubject: tokens.subject,
          externalEmail: tokens.email,
          grantedScopes: tokens.scopes,
          refreshTokenCipher: cipher.cipher as Uint8Array<ArrayBuffer>,
          refreshTokenKeyVer: cipher.keyVersion,
          connectedById: actor.id,
          connectedAt: now,
          lastErrorCode: null,
        };
        const saved = existing
          ? await tx.workspaceIntegration.update({
              where: { id: existing.id },
              data: { ...data, connectionVersion: { increment: 1 } },
            })
          : await tx.workspaceIntegration.create({
              data: { ...data, workspaceId, provider: PROVIDER },
            });
        const changed =
          !!existing && existing.externalSubject !== tokens.subject;
        await writeAudit(tx, {
          actorId: actor.id,
          action: changed
            ? INTEGRATION_EVENTS.accountChanged
            : INTEGRATION_EVENTS.connected,
          targetType: "WorkspaceIntegration",
          targetId: saved.id,
          workspaceId,
          before: existing
            ? { email: existing.externalEmail, status: existing.status }
            : undefined,
          after: {
            provider: PROVIDER,
            email: saved.externalEmail,
            connectionVersion: saved.connectionVersion,
          },
          requestId: actor.requestId,
        });
        forgetAccessToken(workspaceId);
        return existing
          ? {
              token: existing.refreshTokenCipher
                ? decryptField(existing.refreshTokenCipher)
                : null,
              subject: existing.externalSubject,
            }
          : null;
      },
    );
  } catch (error) {
    // Không lưu được: thu hồi token mới để không bỏ lại quyền mồ côi ở Google.
    await revokeToken(tokens.refreshToken);
    return fail(
      error instanceof DomainError ? error.code : "GOOGLE_CONNECT_FAILED",
    );
  }
  // Đổi sang tài khoản khác: thu hồi token cũ SAU khi lưu token mới. Cùng tài
  // khoản thì không thu hồi (thu hồi một token hủy cả quyền đã cấp lại).
  if (previous?.token && previous.subject !== tokens.subject)
    await revokeToken(previous.token);
  return { returnTo: claimed.returnTo, popup: claimed.popup, error: null };
}

// ---------------------------------------------------------------------------
// Ngắt kết nối (6.4)
// ---------------------------------------------------------------------------

/**
 * Thu hồi ở Google rồi xóa hàng; thu hồi thất bại vẫn xóa, audit `revokeFailed`.
 * Cho phép cả khi workspace bị khóa (giáo viên luôn rút được quyền đã cấp).
 * Link Meet đã tạo trên lớp/buổi giữ nguyên.
 */
export async function disconnectGoogle(actor: M02Actor) {
  const current = await teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.workspaceIntegration.findFirst({
        where: { workspaceId, provider: PROVIDER },
      });
      return row
        ? {
            id: row.id,
            version: row.connectionVersion,
            token: row.refreshTokenCipher
              ? decryptField(row.refreshTokenCipher)
              : null,
          }
        : null;
    },
  );
  if (!current) return getGoogleIntegrationStatus(actor);
  const revoked = current.token ? await revokeToken(current.token) : true;
  return teacherTransaction(
    actor,
    { write: false },
    async ({ tx, workspaceId }) => {
      const row = await tx.workspaceIntegration.findFirst({
        where: {
          id: current.id,
          workspaceId,
          connectionVersion: current.version,
        },
        select: { id: true, externalEmail: true },
      });
      if (row) {
        await tx.workspaceIntegration.delete({ where: { id: row.id } });
        await writeAudit(tx, {
          actorId: actor.id,
          action: INTEGRATION_EVENTS.disconnected,
          targetType: "WorkspaceIntegration",
          targetId: row.id,
          workspaceId,
          before: { email: row.externalEmail },
          after: { provider: PROVIDER, revokeFailed: !revoked },
          requestId: actor.requestId,
        });
      }
      forgetAccessToken(workspaceId);
      return {
        ...(await statusIn(tx, actor, workspaceId)),
        revokeFailed: !revoked,
      };
    },
  );
}

// ---------------------------------------------------------------------------
// Token và tạo phòng
// ---------------------------------------------------------------------------

type CachedToken = { version: number; token: string; expiresAt: number };
const tokenCache = new Map<string, CachedToken>();

function forgetAccessToken(workspaceId: string) {
  tokenCache.delete(workspaceId);
}

/** Chỉ dùng trong kiểm thử: xóa cache access token. */
export function resetGoogleTokenCacheForTest() {
  tokenCache.clear();
}

/** Đặt `NEEDS_RECONNECT`, xóa cipher, báo giáo viên một lần (6.5). */
async function markNeedsReconnect(
  actor: M02Actor,
  workspaceId: string,
  integrationId: string,
  version: number,
  errorCode: "INVALID_GRANT" | "SCOPE_MISSING",
) {
  forgetAccessToken(workspaceId);
  await teacherTransaction(actor, { write: false }, async ({ tx }) => {
    const updated = await tx.workspaceIntegration.updateMany({
      where: {
        id: integrationId,
        workspaceId,
        connectionVersion: version,
        status: "ACTIVE",
      },
      data: {
        status: "NEEDS_RECONNECT",
        refreshTokenCipher: null,
        refreshTokenKeyVer: null,
        lastErrorCode: errorCode,
      },
    });
    if (!updated.count) return;
    await writeAudit(tx, {
      actorId: actor.id,
      action: INTEGRATION_EVENTS.needsReconnect,
      targetType: "WorkspaceIntegration",
      targetId: integrationId,
      workspaceId,
      after: { provider: PROVIDER, reason: errorCode },
      requestId: actor.requestId,
    });
    await writeOutbox(tx, {
      type: INTEGRATION_EVENTS.needsReconnect,
      dedupeKey: `${INTEGRATION_EVENTS.needsReconnect}:${integrationId}:${version}`,
      payload: { workspaceId, integrationId, reason: errorCode },
    });
  });
}

async function accessTokenFor(actor: M02Actor, workspaceId: string) {
  const row = await teacherTransaction(
    actor,
    { write: true },
    async ({ tx }) => {
      await requireAvailable(tx);
      return tx.workspaceIntegration.findFirst({
        where: { workspaceId, provider: PROVIDER },
        select: {
          id: true,
          status: true,
          connectionVersion: true,
          refreshTokenCipher: true,
        },
      });
    },
  );
  if (!row) throw googleError("GOOGLE_NOT_CONNECTED");
  if (row.status !== "ACTIVE" || !row.refreshTokenCipher)
    throw googleError("GOOGLE_RECONNECT_REQUIRED");
  const cached = tokenCache.get(workspaceId);
  if (
    cached &&
    cached.version === row.connectionVersion &&
    cached.expiresAt > Date.now() + 60_000
  )
    return { ...row, accessToken: cached.token };
  const config = googleConfig()!;
  const refreshed = await refreshAccessToken(
    config,
    decryptField(row.refreshTokenCipher),
  );
  if (!refreshed.ok) {
    await markNeedsReconnect(
      actor,
      workspaceId,
      row.id,
      row.connectionVersion,
      "INVALID_GRANT",
    );
    throw googleError("GOOGLE_RECONNECT_REQUIRED");
  }
  if (refreshed.refreshToken) {
    const cipher = encryptField(refreshed.refreshToken);
    await teacherTransaction(actor, { write: false }, ({ tx }) =>
      tx.workspaceIntegration.updateMany({
        where: { id: row.id, connectionVersion: row.connectionVersion },
        data: {
          refreshTokenCipher: cipher.cipher as Uint8Array<ArrayBuffer>,
          refreshTokenKeyVer: cipher.keyVersion,
        },
      }),
    );
  }
  tokenCache.set(workspaceId, {
    version: row.connectionVersion,
    token: refreshed.accessToken,
    expiresAt: Date.now() + refreshed.expiresIn * 1000,
  });
  return { ...row, accessToken: refreshed.accessToken };
}

/** Email tài khoản Google đang kết nối (chủ phòng của link sắp tạo). */
async function connectedEmail(actor: M02Actor, workspaceId: string) {
  return teacherTransaction(actor, { write: false }, async ({ tx }) => {
    const row = await tx.workspaceIntegration.findFirst({
      where: { workspaceId, provider: PROVIDER },
      select: { externalEmail: true },
    });
    return row?.externalEmail ?? null;
  });
}

/**
 * Hạn mức QLLH: số link Meet đã tạo trong 1 giờ qua của workspace (mặc định
 * 30, cấu hình `integrations.meet_create_per_hour`). Đếm theo audit.
 */
export async function assertMeetRateLimit(tx: Tx, workspaceId: string) {
  const { perHour } = await readIntegrationSettings(tx);
  const now = await dbNow(tx);
  const used = await tx.auditEvent.count({
    where: {
      workspaceId,
      action: INTEGRATION_EVENTS.meetLinkCreated,
      createdAt: { gt: new Date(now.getTime() - 3_600_000) },
    },
  });
  if (used >= perHour) throw googleError("GOOGLE_RATE_LIMITED", 429);
}

/** Kiểm tra cờ/env/kết nối trước khi gọi Google (lỗi rõ trước mọi thao tác). */
export async function assertMeetReady(tx: Tx, workspaceId: string) {
  await requireAvailable(tx);
  const row = await tx.workspaceIntegration.findFirst({
    where: { workspaceId, provider: PROVIDER },
    select: { status: true },
  });
  if (!row) throw googleError("GOOGLE_NOT_CONNECTED");
  if (row.status !== "ACTIVE") throw googleError("GOOGLE_RECONNECT_REQUIRED");
}

export type CreatedMeetSpace = MeetSpace & { ownerEmail: string | null };

/**
 * Tạo phòng Meet thuộc tài khoản đã kết nối của workspace. Gọi NGOÀI mọi
 * transaction (GM-D06). 401 → làm mới token một lần rồi thử lại.
 */
export async function createMeetSpace(
  actor: M02Actor,
  workspaceId: string,
): Promise<CreatedMeetSpace> {
  const started = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await accessTokenFor(actor, workspaceId);
    const result = await createSpace(token.accessToken);
    meetLog("meet_space_create", {
      workspaceId,
      status: result.status,
      code: result.ok ? null : result.code,
      ms: Date.now() - started,
    });
    if (result.ok) {
      await teacherTransaction(actor, { write: false }, ({ tx }) =>
        tx.workspaceIntegration.updateMany({
          where: { id: token.id },
          data: { lastUsedAt: new Date(), lastErrorCode: null },
        }),
      );
      return {
        ...result.space,
        ownerEmail: await connectedEmail(actor, workspaceId),
      };
    }
    if (result.code === "UNAUTHORIZED" && attempt === 0) {
      forgetAccessToken(workspaceId);
      continue;
    }
    if (
      result.code === "UNAUTHORIZED" ||
      result.code === "GOOGLE_SCOPE_MISSING"
    ) {
      await markNeedsReconnect(
        actor,
        workspaceId,
        token.id,
        token.connectionVersion,
        result.code === "UNAUTHORIZED" ? "INVALID_GRANT" : "SCOPE_MISSING",
      );
      throw googleError("GOOGLE_RECONNECT_REQUIRED");
    }
    const status =
      result.code === "GOOGLE_RATE_LIMITED"
        ? 429
        : result.code === "GOOGLE_UNAVAILABLE"
          ? 503
          : 409;
    throw googleError(result.code, status);
  }
  throw googleError("GOOGLE_UNAVAILABLE", 503);
}

/**
 * Log không PII (mục 10–11): chỉ workspaceId, mã lỗi, mã HTTP, thời gian.
 * Ghi ra stderr dạng JSON một dòng để không phụ thuộc logger của entrypoint.
 */
export function meetLog(event: string, fields: Record<string, unknown>) {
  if (process.env.NODE_ENV === "test" || process.env.VITEST) return;
  console.info(JSON.stringify({ event, ...fields }));
}

// ---------------------------------------------------------------------------
// Job và tiện ích
// ---------------------------------------------------------------------------

/** Dọn `OAuthConnectState` quá hạn (job định kỳ của worker). */
export async function cleanupExpiredOAuthStates(requestId: string) {
  return systemTransaction(requestId, async (tx) => {
    const result = await tx.oAuthConnectState.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return result.count;
  });
}

// ---------------------------------------------------------------------------
// Admin (mục 6.6): chỉ số đếm, không đọc email hay token của workspace nào.
// ---------------------------------------------------------------------------

export type IntegrationAdminOverview = {
  configured: boolean;
  active: number;
  needsReconnect: number;
};

export async function getIntegrationAdminOverview(
  actor: M01Actor,
): Promise<IntegrationAdminOverview> {
  requireAdmin(actor);
  return actorTransaction(actor, async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{ status: string; total: bigint }>
    >`SELECT status::text AS status, total FROM integration_connection_counts() WHERE provider = 'GOOGLE'`;
    const count = (status: string) =>
      Number(rows.find((row) => row.status === status)?.total ?? 0);
    return {
      configured: googleConfig() !== null,
      active: count("ACTIVE"),
      needsReconnect: count("NEEDS_RECONNECT"),
    };
  });
}
