import { Readable } from "node:stream";
import type { ServedObject } from "@qllh/services";

/** Kết quả phục vụ tệp M04 → `Response` (luồng, chuyển hướng 302, 416). */
export function m04FileResponse(served: ServedObject) {
  if (served.kind === "redirect")
    return new Response(null, {
      status: 302,
      headers: { ...served.headers, Location: served.url },
    });
  if (served.kind === "empty")
    return new Response(null, {
      status: served.status,
      headers: served.headers,
    });
  return new Response(
    Readable.toWeb(served.body) as unknown as ReadableStream<Uint8Array>,
    { status: served.status, headers: served.headers },
  );
}

/** `?download=1` → tải xuống; mặc định xem trước. */
export function m04ServeOptions(request: Request) {
  const download = new URL(request.url).searchParams.get("download");
  return {
    mode: download === "1" ? ("attachment" as const) : ("inline" as const),
    range: request.headers.get("range"),
  };
}
