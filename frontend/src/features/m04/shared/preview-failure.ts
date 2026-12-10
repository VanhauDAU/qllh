/**
 * Phân loại lỗi xem trước để báo đúng nguyên nhân thay vì một câu chung
 * "kiểm tra kết nối": tệp không còn trên máy chủ, hết quyền, tệp hỏng,
 * mạng rớt hay máy chủ lỗi tạm thời.
 */
export type PreviewFailure =
  | "missing"
  | "denied"
  | "unreadable"
  | "network"
  | "server";

/** Route tệp trả mã HTTP lỗi. */
export class PreviewHttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP_${status}`);
    this.name = "PreviewHttpError";
  }
}

/** Không tới được máy chủ hoặc đứt khi đang tải byte. */
export class PreviewNetworkError extends Error {
  constructor() {
    super("NETWORK");
    this.name = "PreviewNetworkError";
  }
}

export function failureFromStatus(status: number): PreviewFailure {
  if (status === 404 || status === 410) return "missing";
  if (status === 401 || status === 403) return "denied";
  if (status === 416) return "unreadable";
  return "server";
}

/**
 * Lỗi không phải HTTP/mạng là lỗi đọc nội dung (ZIP/XML hỏng, định dạng cũ):
 * thử lại không giúp gì, nên xếp vào "unreadable".
 */
export function classifyPreviewError(error: unknown): PreviewFailure {
  if (error instanceof PreviewHttpError) return failureFromStatus(error.status);
  if (error instanceof PreviewNetworkError) return "network";
  return "unreadable";
}

function isAbort(error: unknown) {
  return (error as { name?: string } | null)?.name === "AbortError";
}

/**
 * Tải byte qua route có kiểm quyền; lỗi mạng và mã HTTP được đổi thành lỗi
 * có kiểu để `classifyPreviewError` phân loại. Hủy (`AbortError`) giữ nguyên.
 */
export async function fetchPreview(src: string, signal: AbortSignal) {
  let response: Response;
  try {
    response = await fetch(src, { signal, credentials: "same-origin" });
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new PreviewNetworkError();
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new PreviewHttpError(response.status);
  }
  return response;
}

/** Đọc hết thân phản hồi; đứt giữa chừng là lỗi mạng. */
export async function readPreviewBody<T>(read: () => Promise<T>) {
  try {
    return await read();
  } catch (error) {
    if (isAbort(error)) throw error;
    throw new PreviewNetworkError();
  }
}

/**
 * `<img>`/`<audio>`/`<video>` báo lỗi không kèm mã HTTP: hỏi lại route một
 * byte để biết tệp còn không. Tải được mà phần tử vẫn lỗi → tệp hỏng.
 */
export async function probePreviewSource(
  src: string,
): Promise<PreviewFailure> {
  let response: Response;
  try {
    response = await fetch(src, {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Range: "bytes=0-0" },
    });
  } catch {
    return "network";
  }
  await response.body?.cancel().catch(() => undefined);
  return response.ok ? "unreadable" : failureFromStatus(response.status);
}
