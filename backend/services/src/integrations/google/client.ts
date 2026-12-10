/**
 * Gọi Google bằng `fetch` (GM-D04, không SDK): OAuth 2.0 + PKCE, làm mới/thu
 * hồi token và Meet REST API v2 `spaces.create`.
 *
 * Không log URL có `code`, token, link họp hay `meetSpaceName` (mục 10). Lỗi
 * từ Google chỉ ánh xạ thành mã nội bộ; thông điệp gốc không đi ra ngoài.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  DomainError,
  GOOGLE_INTEGRATION_SCOPES,
  isGoogleMeetUri,
  isMeetSpaceName,
  type IntegrationErrorCode,
} from "@qllh/domain";

export type GoogleEndpoints = {
  authorize: string;
  token: string;
  revoke: string;
  meet: string;
};

const DEFAULT_ENDPOINTS: GoogleEndpoints = {
  authorize: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
  revoke: "https://oauth2.googleapis.com/revoke",
  meet: "https://meet.googleapis.com",
};

let endpoints: GoogleEndpoints = DEFAULT_ENDPOINTS;

/**
 * Chỉ dùng trong kiểm thử: trỏ tới server Google giả (mục 12). Không có env
 * tương ứng nên production luôn gọi đúng địa chỉ Google.
 */
export function configureGoogleEndpointsForTest(
  value: Partial<GoogleEndpoints> | null,
) {
  endpoints = value ? { ...DEFAULT_ENDPOINTS, ...value } : DEFAULT_ENDPOINTS;
}

export type GoogleConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
};

/** Env chỉ ở `backend/.env` (mục 11). Thiếu biến → tính năng ẩn. */
export function googleConfig(): GoogleConfig | null {
  const clientId = process.env.GOOGLE_INTEGRATION_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_INTEGRATION_CLIENT_SECRET?.trim();
  const redirectUri = process.env.GOOGLE_INTEGRATION_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri) return null;
  return { clientId, clientSecret, redirectUri };
}

export function googleError(
  code: IntegrationErrorCode,
  status = 409,
  details?: Record<string, unknown>,
) {
  return new DomainError(code, undefined, status, details);
}

export function pkcePair() {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

export function authorizeUrl(
  config: GoogleConfig,
  input: { state: string; challenge: string },
) {
  const url = new URL(endpoints.authorize);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: GOOGLE_INTEGRATION_SCOPES.join(" "),
    access_type: "offline",
    // Luôn hiện màn chọn tài khoản: giáo viên chủ động chọn tài khoản khác
    // tài khoản đăng nhập; không dùng login_hint (mục 6.1).
    prompt: "consent select_account",
    include_granted_scopes: "false",
    state: input.state,
    code_challenge: input.challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

const TIMEOUT_MS = 10_000;

type FetchResult = { status: number; json: Record<string, unknown> | null };

async function call(
  url: string,
  init: RequestInit,
  timeoutMs = TIMEOUT_MS,
): Promise<FetchResult> {
  const response = await fetch(url, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const json = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  return { status: response.status, json };
}

function form(values: Record<string, string>) {
  return {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values).toString(),
  } satisfies RequestInit;
}

/** Payload id_token (nhận trực tiếp từ endpoint token qua TLS, OIDC 3.1.3.7). */
function idTokenClaims(idToken: unknown, config: GoogleConfig) {
  if (typeof idToken !== "string") return null;
  const part = idToken.split(".")[1];
  if (!part) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(part, "base64url").toString("utf8"),
    ) as Record<string, unknown>;
    const aud = claims.aud;
    const audOk = Array.isArray(aud)
      ? aud.includes(config.clientId)
      : aud === config.clientId;
    const issOk =
      claims.iss === "https://accounts.google.com" ||
      claims.iss === "accounts.google.com";
    if (!audOk || !issOk) return null;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    if (typeof claims.email !== "string" || !claims.email) return null;
    return {
      sub: claims.sub.slice(0, 255),
      email: claims.email.trim().toLowerCase().slice(0, 320),
    };
  } catch {
    return null;
  }
}

export type ExchangedTokens = {
  refreshToken: string;
  accessToken: string;
  expiresIn: number;
  scopes: string[];
  subject: string;
  email: string;
};

/** Đổi `code` lấy token (một lần). Lỗi → GOOGLE_CONNECT_FAILED. */
export async function exchangeCode(
  config: GoogleConfig,
  input: { code: string; verifier: string },
): Promise<ExchangedTokens> {
  let result: FetchResult;
  try {
    result = await call(
      endpoints.token,
      form({
        grant_type: "authorization_code",
        code: input.code,
        code_verifier: input.verifier,
        client_id: config.clientId,
        client_secret: config.clientSecret,
        redirect_uri: config.redirectUri,
      }),
    );
  } catch {
    throw googleError("GOOGLE_UNAVAILABLE", 503);
  }
  if (result.status >= 500) throw googleError("GOOGLE_UNAVAILABLE", 503);
  const json = result.json ?? {};
  if (result.status !== 200) throw googleError("GOOGLE_CONNECT_FAILED", 400);
  const claims = idTokenClaims(json.id_token, config);
  const scopes =
    typeof json.scope === "string"
      ? json.scope.split(/\s+/).filter(Boolean)
      : [];
  if (
    !claims ||
    typeof json.access_token !== "string" ||
    typeof json.refresh_token !== "string"
  )
    throw googleError("GOOGLE_CONNECT_FAILED", 400);
  return {
    refreshToken: json.refresh_token,
    accessToken: json.access_token,
    expiresIn: typeof json.expires_in === "number" ? json.expires_in : 3600,
    scopes,
    subject: claims.sub,
    email: claims.email,
  };
}

export type RefreshResult =
  | {
      ok: true;
      accessToken: string;
      expiresIn: number;
      /** Google đôi khi cấp refresh token mới (xoay vòng). */
      refreshToken?: string;
    }
  | { ok: false; reason: "INVALID_GRANT" };

/** Làm mới access token. `invalid_grant` → kết nối cần kết nối lại (6.5). */
export async function refreshAccessToken(
  config: GoogleConfig,
  refreshToken: string,
): Promise<RefreshResult> {
  let result: FetchResult;
  try {
    result = await call(
      endpoints.token,
      form({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
    );
  } catch {
    throw googleError("GOOGLE_UNAVAILABLE", 503);
  }
  const json = result.json ?? {};
  if (result.status === 400 || result.status === 401) {
    if (json.error === "invalid_grant")
      return { ok: false, reason: "INVALID_GRANT" };
    throw googleError("GOOGLE_UNAVAILABLE", 503);
  }
  if (result.status === 429) throw googleError("GOOGLE_RATE_LIMITED", 429);
  if (result.status !== 200 || typeof json.access_token !== "string")
    throw googleError("GOOGLE_UNAVAILABLE", 503);
  return {
    ok: true,
    accessToken: json.access_token,
    expiresIn: typeof json.expires_in === "number" ? json.expires_in : 3600,
    ...(typeof json.refresh_token === "string"
      ? { refreshToken: json.refresh_token }
      : {}),
  };
}

/** Thu hồi token ở Google. Trả `false` nếu thất bại (không ném lỗi). */
export async function revokeToken(token: string) {
  try {
    const result = await call(endpoints.revoke, form({ token }));
    // Token đã hết hiệu lực cũng coi như đã thu hồi.
    return result.status === 200 || result.status === 400;
  } catch {
    return false;
  }
}

export type MeetSpace = { meetingUri: string; spaceName: string };

export type CreateSpaceResult =
  | { ok: true; space: MeetSpace; status: number }
  | { ok: false; code: IntegrationErrorCode | "UNAUTHORIZED"; status: number };

function insufficientScope(json: Record<string, unknown> | null) {
  const error = json?.error as Record<string, unknown> | undefined;
  const details = Array.isArray(error?.details) ? error.details : [];
  return (
    error?.status === "PERMISSION_DENIED" &&
    details.some(
      (detail) =>
        (detail as Record<string, unknown>)?.reason ===
        "ACCESS_TOKEN_SCOPE_INSUFFICIENT",
    )
  );
}

/**
 * `POST /v2/spaces` (timeout 10 giây, thử lại một lần với 5xx/lỗi mạng).
 * Giữ cấu hình vào phòng mặc định của Google (Q05).
 */
export async function createSpace(
  accessToken: string,
): Promise<CreateSpaceResult> {
  let last: CreateSpaceResult = {
    ok: false,
    code: "GOOGLE_UNAVAILABLE",
    status: 0,
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    let result: FetchResult;
    try {
      result = await call(`${endpoints.meet}/v2/spaces`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: "{}",
      });
    } catch {
      last = { ok: false, code: "GOOGLE_UNAVAILABLE", status: 0 };
      continue;
    }
    const { status, json } = result;
    if (status >= 500) {
      last = { ok: false, code: "GOOGLE_UNAVAILABLE", status };
      continue;
    }
    if (status === 200) {
      const uri = json?.meetingUri;
      const name = json?.name;
      if (!isGoogleMeetUri(uri) || !isMeetSpaceName(name))
        return { ok: false, code: "GOOGLE_UNAVAILABLE", status };
      return { ok: true, space: { meetingUri: uri, spaceName: name }, status };
    }
    if (status === 401) return { ok: false, code: "UNAUTHORIZED", status };
    if (status === 429)
      return { ok: false, code: "GOOGLE_RATE_LIMITED", status };
    if (status === 403)
      return {
        ok: false,
        code: insufficientScope(json)
          ? "GOOGLE_SCOPE_MISSING"
          : "GOOGLE_MEET_NOT_ALLOWED",
        status,
      };
    return { ok: false, code: "GOOGLE_UNAVAILABLE", status };
  }
  return last;
}
