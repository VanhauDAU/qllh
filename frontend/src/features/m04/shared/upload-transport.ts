/**
 * Vận chuyển tải lên M04 (thiết kế 8.1, 8.2, 11): xin phiếu → PUT thẳng lên
 * kho (một lần hoặc nhiều phần 10 MB, thu ETag) → báo hoàn tất → hỏi trạng
 * thái tới khi xác minh xong. Không React, không phụ thuộc trình duyệt trực
 * tiếp: `fetch`, PUT (XHR để có tiến độ) và `sleep` tiêm vào để test được.
 *
 * Không bao giờ ghi log hay lưu URL ký ra ngoài bộ nhớ của lượt tải.
 */
import {
  checkExtension,
  effectiveMaxBytes,
  M04_LIMITS,
  type CreateUploadInput,
  type FormatGroup,
  type M04UploadPurpose,
  type UploadPartUrl,
  type UploadStatusView,
  type UploadTicket,
} from "@qllh/domain";

export const UPLOAD_API = "/api/m04/uploads";
/** Học viên tải tệp bài nộp: cùng giao thức, quyền kiểm theo bài (M05 mục 8.5). */
export const MEMBER_UPLOAD_API = "/api/m05/me/uploads";

export function uploadApi(purpose: M04UploadPurpose) {
  return purpose === "SUBMISSION_FILE" ? MEMBER_UPLOAD_API : UPLOAD_API;
}

export type UploadPhase =
  | "queued"
  | "uploading"
  | "processing"
  | "ready"
  | "rejected"
  | "failed"
  | "cancelled";

export type UploadSnapshot = {
  phase: UploadPhase;
  /** Byte đã gửi lên kho. */
  loaded: number;
  total: number;
  /** Mã lý do khi `rejected`/`failed`. */
  code: string | null;
  details?: Record<string, unknown>;
  /** Hệ thống báo lỗi kỹ thuật khi xử lý và sẽ tự thử lại (`FAILED`). */
  serverRetrying?: boolean;
  /** Đã hỏi quá lâu mà vẫn đang kiểm tra: ngừng hỏi, tệp sẽ tự xuất hiện. */
  stalled?: boolean;
  uploadId: string | null;
  result: UploadStatusView | null;
};

export type PutResult = { status: number; etag: string | null };

export type PutBlob = (
  url: string,
  body: Blob,
  options: {
    signal: AbortSignal;
    contentType?: string;
    onProgress?: (loaded: number) => void;
  },
) => Promise<PutResult>;

export type TransportDeps = {
  fetch: typeof fetch;
  put: PutBlob;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  now: () => number;
};

export type UploadOptions = {
  purpose: M04UploadPurpose;
  context?: CreateUploadInput["context"];
};

/** Tệp cần tải (File của trình duyệt hoặc Blob có tên — để test). */
export type UploadFile = Blob & { name: string };

// ---------------------------------------------------------------------------
// Kiểm tra trước ở trình duyệt (cùng luật với server, báo lý do ngay)
// ---------------------------------------------------------------------------

export type Precheck =
  | { ok: true; group: FormatGroup; mime: string }
  | { ok: false; code: string; details?: Record<string, unknown> };

export function precheckFile(
  file: { name: string; size: number },
  purpose: M04UploadPurpose,
): Precheck {
  const extension = checkExtension(file.name, purpose);
  if (!extension.ok) return { ok: false, code: extension.code };
  if (file.size <= 0) return { ok: false, code: "FILE_EMPTY" };
  const maxBytes = effectiveMaxBytes(extension.group, purpose);
  if (file.size > maxBytes)
    return { ok: false, code: "FILE_TOO_LARGE", details: { maxBytes } };
  return { ok: true, group: extension.group, mime: extension.mime };
}

// ---------------------------------------------------------------------------
// Phân loại lỗi
// ---------------------------------------------------------------------------

/** Lỗi do chính tệp: thử lại không giúp được. */
const REJECTION_CODES = new Set([
  "FILE_TYPE_BLOCKED",
  "FILE_TYPE_NOT_ALLOWED",
  "FILE_TOO_LARGE",
  "FILE_EMPTY",
  "TYPE_MISMATCH",
  "MACRO_NOT_ALLOWED",
  "IMAGE_TOO_LARGE",
  "PROCESSING_FAILED",
  "VALIDATION_ERROR",
]);

/** Phiếu tải cũ không dùng được nữa: thử lại phải xin phiếu mới. */
const RESET_CODES = new Set([
  "UPLOAD_EXPIRED",
  "UPLOAD_MISMATCH",
  "UPLOAD_NOT_FOUND",
]);

class UploadFailure extends Error {
  constructor(
    readonly code: string,
    readonly kind: "rejected" | "failed",
    readonly details?: Record<string, unknown>,
  ) {
    super(code);
  }
}

function failure(code: string, details?: Record<string, unknown>) {
  return new UploadFailure(
    code,
    REJECTION_CODES.has(code) ? "rejected" : "failed",
    details,
  );
}

function isAbort(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name: string }).name === "AbortError"
  );
}

type ApiResponse<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      status: number;
      code: string;
      details?: Record<string, unknown>;
    };

/** Gọi API JSON theo envelope M01 (`{data}` / `{error:{code,details}}`). */
async function callApi<T>(
  deps: TransportDeps,
  url: string,
  init: { method: string; body?: unknown; signal?: AbortSignal },
): Promise<ApiResponse<T>> {
  let response: Response;
  try {
    response = await deps.fetch(url, {
      method: init.method,
      headers:
        init.body === undefined
          ? undefined
          : { "content-type": "application/json" },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: init.signal,
      credentials: "same-origin",
    });
  } catch (error) {
    if (isAbort(error)) throw error;
    return { ok: false, status: 0, code: "NETWORK_ERROR" };
  }
  const json = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { code?: string; details?: Record<string, unknown> };
  } | null;
  if (response.ok) return { ok: true, data: json?.data as T };
  const code =
    json?.error?.code ??
    (response.status === 404 || response.status >= 500
      ? "UNAVAILABLE"
      : `HTTP_${response.status}`);
  return {
    ok: false,
    status: response.status,
    code,
    details: json?.error?.details,
  };
}

function apiFailure(result: {
  status: number;
  code: string;
  details?: Record<string, unknown>;
}) {
  return failure(result.code, result.details);
}

// ---------------------------------------------------------------------------
// Một lượt tải
// ---------------------------------------------------------------------------

type Stage = "create" | "upload" | "complete" | "poll";

const NETWORK_ATTEMPTS = 3;
const POLL_FIRST_MS = 1000;
const POLL_MAX_MS = 8000;
const POLL_BUDGET_MS = 10 * 60 * 1000;
const POLL_ERRORS_MAX = 5;

/**
 * Một tệp: `start()` chạy hết luồng, `retry()` chạy lại từ bước lỗi (giữ các
 * phần đã gửi), `cancel()` dừng mạng đang chạy và hủy phiếu trên máy chủ.
 */
export class UploadJob {
  private snapshot: UploadSnapshot;
  private stage: Stage = "create";
  private ticket: UploadTicket | null = null;
  private partUrls = new Map<number, string>();
  private etags = new Map<number, string>();
  private controller: AbortController | null = null;
  private running: Promise<UploadSnapshot> | null = null;
  private cancelled = false;

  constructor(
    readonly file: UploadFile,
    private readonly options: UploadOptions,
    private readonly deps: TransportDeps,
    private readonly onUpdate: (snapshot: UploadSnapshot) => void = () => {},
  ) {
    this.snapshot = {
      phase: "queued",
      loaded: 0,
      total: file.size,
      code: null,
      uploadId: null,
      result: null,
    };
  }

  private get api() {
    return uploadApi(this.options.purpose);
  }

  get state() {
    return this.snapshot;
  }

  private update(patch: Partial<UploadSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.onUpdate(this.snapshot);
  }

  start() {
    if (this.running) return this.running;
    this.running = this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Chạy lại từ bước lỗi; tệp bị từ chối hoặc đã xong thì không làm gì. */
  retry() {
    const { phase, stalled } = this.snapshot;
    if (phase === "failed" || (phase === "processing" && stalled))
      return this.start();
    return Promise.resolve(this.snapshot);
  }

  async cancel() {
    if (this.cancelled) return;
    const { phase } = this.snapshot;
    if (phase === "ready" || phase === "rejected") return;
    this.cancelled = true;
    this.controller?.abort();
    const uploadId = this.ticket?.uploadId;
    this.update({ phase: "cancelled", code: null });
    if (uploadId)
      await callApi(this.deps, `${this.api}/${encodeURIComponent(uploadId)}`, {
        method: "DELETE",
      }).catch(() => undefined);
  }

  private async run(): Promise<UploadSnapshot> {
    if (this.cancelled) return this.snapshot;
    const controller = new AbortController();
    this.controller = controller;
    const { signal } = controller;
    try {
      if (this.stage === "create") {
        this.update({ phase: "uploading", code: null, details: undefined });
        await this.create(signal);
        this.stage = "upload";
      }
      if (this.stage === "upload") {
        this.update({ phase: "uploading", code: null, details: undefined });
        await this.send(signal);
        this.stage = "complete";
      }
      if (this.stage === "complete") {
        this.update({ phase: "processing", code: null, details: undefined });
        await this.complete(signal);
        this.stage = "poll";
      }
      this.update({
        phase: "processing",
        code: null,
        stalled: false,
        serverRetrying: false,
      });
      await this.poll(signal);
    } catch (error) {
      if (this.cancelled || isAbort(error)) return this.snapshot;
      const problem =
        error instanceof UploadFailure ? error : failure("UNKNOWN");
      if (RESET_CODES.has(problem.code)) this.resetTicket();
      this.update({
        phase: problem.kind,
        code: problem.code,
        details: problem.details,
      });
    } finally {
      if (this.controller === controller) this.controller = null;
    }
    return this.snapshot;
  }

  /** Phiếu hỏng/hết hạn: bỏ, lần sau xin phiếu mới từ đầu. */
  private resetTicket() {
    const old = this.ticket?.uploadId;
    this.ticket = null;
    this.partUrls.clear();
    this.etags.clear();
    this.stage = "create";
    this.update({ uploadId: null, loaded: 0 });
    if (old)
      void callApi(this.deps, `${this.api}/${encodeURIComponent(old)}`, {
        method: "DELETE",
      }).catch(() => undefined);
  }

  private async create(signal: AbortSignal) {
    const body: CreateUploadInput = {
      purpose: this.options.purpose,
      name: this.file.name.slice(0, 255),
      bytes: this.file.size,
      declaredMime: this.declaredMime(),
      context: this.options.context ?? {},
    };
    const result = await this.withRetries(
      () =>
        callApi<UploadTicket>(this.deps, this.api, {
          method: "POST",
          body,
          signal,
        }),
      signal,
    );
    if (!result.ok) {
      // Hết chỗ là kho của giáo viên: học viên cần lời nhắn khác, không số liệu.
      if (
        result.code === "QUOTA_EXCEEDED" &&
        this.options.purpose === "SUBMISSION_FILE"
      )
        throw failure("CLASS_QUOTA_EXCEEDED");
      throw apiFailure(result);
    }
    const ticket = result.data;
    if (!ticket?.uploadId) throw failure("UNAVAILABLE");
    this.ticket = ticket;
    this.partUrls.clear();
    this.etags.clear();
    for (const part of ticket.parts ?? [])
      this.partUrls.set(part.partNumber, part.url);
    this.update({ uploadId: ticket.uploadId });
  }

  private declaredMime() {
    return (this.file.type || "application/octet-stream").slice(0, 100);
  }

  /** Thử lại lỗi mạng/5xx vài lần trước khi báo người dùng. */
  private async withRetries<T>(
    action: () => Promise<ApiResponse<T>>,
    signal: AbortSignal,
  ) {
    let result = await action();
    for (let attempt = 1; attempt < NETWORK_ATTEMPTS; attempt += 1) {
      if (result.ok || !(result.status === 0 || result.status >= 500))
        return result;
      await this.deps.sleep(500 * 2 ** attempt, signal);
      result = await action();
    }
    return result;
  }

  private async putWithRetries(
    /** `refresh` = URL cũ bị từ chối (403), cần xin URL mới. */
    url: (refresh: boolean) => Promise<string>,
    body: Blob,
    signal: AbortSignal,
    contentType: string | undefined,
    onProgress: (loaded: number) => void,
  ) {
    let refreshed = false;
    let refresh = false;
    for (let attempt = 0; ; attempt += 1) {
      let response: PutResult;
      const target = await url(refresh);
      refresh = false;
      try {
        response = await this.deps.put(target, body, {
          signal,
          contentType,
          onProgress,
        });
      } catch (error) {
        if (isAbort(error) || signal.aborted) throw error;
        if (attempt + 1 >= NETWORK_ATTEMPTS) throw failure("NETWORK_ERROR");
        onProgress(0);
        await this.deps.sleep(500 * 2 ** (attempt + 1), signal);
        continue;
      }
      if (response.status >= 200 && response.status < 300) return response;
      onProgress(0);
      if (response.status === 403) {
        // URL ký hết hạn: phần nhiều lần xin URL mới một lần; một lần thì xin phiếu mới.
        if (this.ticket?.mode === "MULTIPART" && !refreshed) {
          refreshed = true;
          refresh = true;
          continue;
        }
        throw failure("UPLOAD_EXPIRED");
      }
      if (response.status >= 500 && attempt + 1 < NETWORK_ATTEMPTS) {
        await this.deps.sleep(500 * 2 ** (attempt + 1), signal);
        continue;
      }
      throw failure("UPLOAD_FAILED");
    }
  }

  private async send(signal: AbortSignal) {
    const ticket = this.ticket!;
    if (ticket.mode === "SINGLE") {
      if (!ticket.url) throw failure("UNAVAILABLE");
      await this.putWithRetries(
        async () => ticket.url!,
        this.file,
        signal,
        this.declaredMime(),
        (loaded) => this.update({ loaded }),
      );
      this.update({ loaded: this.file.size });
      return;
    }

    const partBytes = ticket.partBytes ?? M04_LIMITS.multipartPartBytes;
    const partCount =
      ticket.partCount ?? Math.max(1, Math.ceil(this.file.size / partBytes));
    const partSize = (partNumber: number) =>
      Math.min(partBytes, this.file.size - (partNumber - 1) * partBytes);
    const doneBytes = () =>
      [...this.etags.keys()].reduce((sum, part) => sum + partSize(part), 0);
    this.update({ loaded: doneBytes() });

    for (let partNumber = 1; partNumber <= partCount; partNumber += 1) {
      if (this.etags.has(partNumber)) continue;
      const start = (partNumber - 1) * partBytes;
      const body = this.file.slice(start, start + partSize(partNumber));
      const base = doneBytes();
      const response = await this.putWithRetries(
        async (refresh) => {
          if (refresh) this.partUrls.delete(partNumber);
          if (!this.partUrls.has(partNumber))
            await this.requestPartUrls(partNumber, partCount, signal);
          const url = this.partUrls.get(partNumber);
          if (!url) throw failure("UNAVAILABLE");
          return url;
        },
        body,
        signal,
        undefined,
        (loaded) => this.update({ loaded: base + loaded }),
      );
      // Bucket phải ExposeHeaders ETag (thiết kế 8.2); thiếu thì không hoàn tất được.
      if (!response.etag) throw failure("UPLOAD_FAILED", { reason: "ETAG" });
      this.etags.set(partNumber, response.etag);
      this.update({ loaded: doneBytes() });
    }
  }

  /** Xin URL cho phần còn thiếu theo lô (≤ 20 phần một lần). */
  private async requestPartUrls(
    from: number,
    partCount: number,
    signal: AbortSignal,
  ) {
    const partNumbers: number[] = [];
    for (
      let part = from;
      part <= partCount &&
      partNumbers.length < M04_LIMITS.multipartPartsPerRequest;
      part += 1
    )
      if (!this.etags.has(part)) partNumbers.push(part);
    const uploadId = encodeURIComponent(this.ticket!.uploadId);
    const result = await this.withRetries(
      () =>
        callApi<{ parts: UploadPartUrl[] }>(
          this.deps,
          `${this.api}/${uploadId}/parts`,
          { method: "POST", body: { partNumbers }, signal },
        ),
      signal,
    );
    if (!result.ok) throw apiFailure(result);
    for (const part of result.data?.parts ?? [])
      this.partUrls.set(part.partNumber, part.url);
  }

  private async complete(signal: AbortSignal) {
    const ticket = this.ticket!;
    const body =
      ticket.mode === "MULTIPART"
        ? {
            parts: [...this.etags.entries()]
              .sort(([a], [b]) => a - b)
              .map(([partNumber, etag]) => ({ partNumber, etag })),
          }
        : {};
    const result = await this.withRetries(
      () =>
        callApi<UploadStatusView | null>(
          this.deps,
          `${this.api}/${encodeURIComponent(ticket.uploadId)}/complete`,
          { method: "POST", body, signal },
        ),
      signal,
    );
    if (!result.ok) throw apiFailure(result);
  }

  private async poll(signal: AbortSignal) {
    const uploadId = encodeURIComponent(this.ticket!.uploadId);
    const startedAt = this.deps.now();
    let delay = POLL_FIRST_MS;
    let errors = 0;
    for (;;) {
      const result = await callApi<UploadStatusView>(
        this.deps,
        `${this.api}/${uploadId}`,
        { method: "GET", signal },
      );
      if (!result.ok) {
        if (RESET_CODES.has(result.code) || REJECTION_CODES.has(result.code))
          throw apiFailure(result);
        errors += 1;
        if (errors >= POLL_ERRORS_MAX) throw apiFailure(result);
      } else {
        errors = 0;
        const view = result.data;
        switch (view?.status) {
          case "READY":
            this.update({
              phase: "ready",
              result: view,
              loaded: this.file.size,
              serverRetrying: false,
            });
            return;
          case "REJECTED":
            this.update({
              phase: "rejected",
              code: view.rejectionCode ?? "PROCESSING_FAILED",
              result: view,
            });
            return;
          case "FAILED":
            // Lỗi kỹ thuật: worker tự thử lại; "Thử lại" chỉ hỏi lại trạng thái.
            this.update({
              phase: "failed",
              code: "PROCESSING_FAILED",
              serverRetrying: true,
              result: view,
            });
            return;
          case "TRASHED":
            this.update({ phase: "cancelled", result: view });
            return;
          default:
            break;
        }
      }
      if (this.deps.now() - startedAt >= POLL_BUDGET_MS) {
        this.update({ phase: "processing", stalled: true });
        return;
      }
      await this.deps.sleep(delay, signal);
      delay = Math.min(POLL_MAX_MS, Math.round(delay * 1.5));
    }
  }
}

// ---------------------------------------------------------------------------
// Phụ thuộc mặc định của trình duyệt
// ---------------------------------------------------------------------------

function abortError() {
  return new DOMException("Aborted", "AbortError");
}

/** PUT bằng XMLHttpRequest để có tiến độ tải lên; đọc ETag từ header. */
export function xhrPut(XHR: typeof XMLHttpRequest = XMLHttpRequest): PutBlob {
  return (url, body, { signal, contentType, onProgress }) =>
    new Promise<PutResult>((resolve, reject) => {
      if (signal.aborted) {
        reject(abortError());
        return;
      }
      const xhr = new XHR();
      const onAbort = () => xhr.abort();
      xhr.open("PUT", url);
      if (contentType) xhr.setRequestHeader("content-type", contentType);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(event.loaded);
      };
      xhr.onload = () => {
        signal.removeEventListener("abort", onAbort);
        resolve({ status: xhr.status, etag: xhr.getResponseHeader("ETag") });
      };
      xhr.onerror = () => {
        signal.removeEventListener("abort", onAbort);
        reject(new TypeError("NETWORK_ERROR"));
      };
      xhr.onabort = () => {
        signal.removeEventListener("abort", onAbort);
        reject(abortError());
      };
      signal.addEventListener("abort", onAbort, { once: true });
      xhr.send(body);
    });
}

export function abortableSleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function browserTransportDeps(): TransportDeps {
  return {
    fetch: (input, init) => fetch(input, init),
    put: xhrPut(),
    sleep: abortableSleep,
    now: () => Date.now(),
  };
}
