import { randomBytes } from "node:crypto";
import { getTeacherActor } from "@qllh/backend/portals/teacher";
import { DomainError } from "@qllh/domain";
import { portalSubdomains } from "@qllh/domain/server";
import { completeGoogleConnect } from "@qllh/services";

const FALLBACK_RETURN = "/giaovien/workspace?tab=integrations";

/** Origin cố định của QLLH cho `postMessage` (mục 10). */
function appOrigin(request: Request) {
  try {
    return (
      portalSubdomains()?.portals.teacher ??
      new URL(process.env.BETTER_AUTH_URL ?? request.url).origin
    );
  } catch {
    return new URL(request.url).origin;
  }
}

function withResult(returnTo: string, error: string | null) {
  const url = new URL(returnTo, "http://qllh.local");
  url.searchParams.delete("google");
  url.searchParams.delete("google_error");
  if (error) url.searchParams.set("google_error", error);
  else url.searchParams.set("google", "connected");
  return `${url.pathname}${url.search}`;
}

function attr(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** JSON an toàn khi nhúng trong <script>. */
function scriptJson(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

const SECURITY_HEADERS = {
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
} as const;

/**
 * Trang nhỏ cho cửa sổ bật lên: báo kết quả về trang QLLH đang chờ qua
 * `BroadcastChannel` (cùng origin) và `postMessage` tới opener với origin cố
 * định — trang Google đặt COOP nên `window.opener` có thể đã bị cắt — rồi tự
 * đóng; không đóng được thì chuyển về `returnTo`. Không chứa token hay `code`.
 */
function popupPage(request: Request, target: string, error: string | null) {
  const nonce = randomBytes(16).toString("base64");
  const origin = appOrigin(request);
  const message = scriptJson({
    type: "qllh:google-connect",
    ok: !error,
    error,
  });
  const html = `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Google · QLLH</title>
<style>body{font:15px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;box-sizing:border-box;background:#fff;color:#111}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}a{color:#9cf}}</style>
</head><body><p>${error ? "Không kết nối được Google. / 未能连接 Google。 / Could not connect Google." : "Đã kết nối Google. / 已连接 Google。 / Google connected."}<br><a href="${attr(target)}">Quay lại / 返回 / Back</a></p>
<script nonce="${nonce}">(function(){var m=${message};var o=${scriptJson(origin)};var t=${scriptJson(target)};var sent=false;try{var c=new BroadcastChannel("qllh-google-connect");c.postMessage(m);c.close();sent=true;}catch(e){}try{if(window.opener&&!window.opener.closed){window.opener.postMessage(m,o);sent=true;}}catch(e){}if(sent){window.close();setTimeout(function(){location.replace(t);},500);}else{location.replace(t);}})();</script>
</body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    },
  });
}

/** Callback Google OAuth (SQ-GM-01). Không log URL (có `code`). */
export async function GET(request: Request) {
  const callback = new URL(request.url);
  const domains = portalSubdomains();
  // Giữ URI đã đăng ký với Google. Cửa sổ nhỏ xử lý kết quả trên cùng
  // origin với trang giáo viên để BroadcastChannel vẫn nhận được tín hiệu.
  if (
    domains &&
    (request.headers.get("host") ?? callback.host) ===
      new URL(domains.origin).host
  ) {
    const teacherCallback = new URL(
      "/api/integrations/google/callback",
      domains.portals.teacher,
    );
    teacherCallback.search = callback.search;
    return new Response(null, {
      status: 303,
      headers: { ...SECURITY_HEADERS, location: teacherCallback.href },
    });
  }
  const params = callback.searchParams;
  const input = {
    state: params.get("state") ?? "",
    code: params.get("code") ?? undefined,
    error: params.get("error") ?? undefined,
  };
  try {
    const actor = await getTeacherActor(request.headers, { mutation: true });
    const result = await completeGoogleConnect(actor, input);
    const target = withResult(result.returnTo, result.error);
    if (result.popup) return popupPage(request, target, result.error);
    return new Response(null, {
      status: 303,
      headers: { ...SECURITY_HEADERS, location: target },
    });
  } catch (error) {
    const code =
      error instanceof DomainError ? error.code : "GOOGLE_CONNECT_FAILED";
    // Chưa biết cửa sổ bật lên hay chuyển trang: trang nhỏ xử lý cả hai.
    return popupPage(request, withResult(FALLBACK_RETURN, code), code);
  }
}
