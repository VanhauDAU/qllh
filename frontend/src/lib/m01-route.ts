import { DomainError } from "@qllh/domain";

function expectedOrigin(request: Request) {
  const url = new URL(request.url);
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    url.protocol.replace(":", "");
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim() ||
    url.host;
  return `${proto}://${host}`;
}

export async function readJson(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) {
    let parsedOrigin: string;
    try {
      parsedOrigin = new URL(origin).origin;
    } catch {
      throw new DomainError("CSRF_ORIGIN_REJECTED", undefined, 403);
    }
    if (parsedOrigin !== expectedOrigin(request))
      throw new DomainError("CSRF_ORIGIN_REJECTED", undefined, 403);
  }
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new DomainError("CSRF_ORIGIN_REJECTED", undefined, 403);
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json"))
    throw new DomainError("JSON_REQUIRED", undefined, 415);
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 1024 * 1024)
    throw new DomainError("PAYLOAD_TOO_LARGE", undefined, 413);
  return request.json() as Promise<unknown>;
}

export function jsonResponse(data: unknown, init?: ResponseInit) {
  return new Response(
    JSON.stringify(data, (_key, value) =>
      typeof value === "bigint" ? value.toString() : value,
    ),
    {
      ...init,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        ...init?.headers,
      },
    },
  );
}

/**
 * Header `Idempotency-Key` cho lệnh tạo dễ bị gửi lặp. Không có header →
 * undefined; có nhưng sai định dạng thì service trả lỗi validation.
 */
export function idempotencyKey(request: Request) {
  return request.headers.get("idempotency-key") ?? undefined;
}
