import { describe, expect, it, vi } from "vitest";
import {
  precheckFile,
  UploadJob,
  xhrPut,
  type PutBlob,
  type TransportDeps,
  type UploadFile,
  type UploadSnapshot,
} from "../../frontend/src/features/m04/shared/upload-transport";

type Call = { method: string; url: string; body: unknown };
type Reply = { status?: number; json?: unknown };
type Route = (call: Call) => Reply | undefined;

function file(bytes: number, name = "bai-1.pdf", type = "application/pdf") {
  return Object.assign(new Blob(["x".repeat(bytes)], { type }), {
    name,
  }) as UploadFile;
}

/** fetch giả theo bảng route; ghi lại mọi lời gọi. */
function fakeFetch(route: Route) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.signal?.aborted)
        throw new DOMException("Aborted", "AbortError");
      const call = {
        method: init?.method ?? "GET",
        url: String(input),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
      calls.push(call);
      const reply = route(call) ?? { status: 404, json: null };
      return new Response(
        reply.json === undefined ? null : JSON.stringify(reply.json),
        { status: reply.status ?? 200 },
      );
    },
  );
  return { fetch: fetchMock as unknown as typeof fetch, calls };
}

function deps(fetchImpl: typeof fetch, put: PutBlob): TransportDeps {
  let clock = 0;
  return {
    fetch: fetchImpl,
    put,
    sleep: async (ms, signal) => {
      if (signal.aborted) throw new DOMException("Aborted", "AbortError");
      clock += ms;
    },
    now: () => clock,
  };
}

const ready = {
  uploadId: "u1",
  status: "READY",
  rejectionCode: null,
  bytes: 25,
  documentId: "d1",
  versionId: "v1",
};

describe("precheckFile", () => {
  it("rejects blocked, unknown, empty and oversized files before any request", () => {
    expect(
      precheckFile({ name: "virus.exe", size: 10 }, "DOCUMENT_FILE"),
    ).toEqual({
      ok: false,
      code: "FILE_TYPE_BLOCKED",
    });
    expect(precheckFile({ name: "a.heic", size: 10 }, "DOCUMENT_FILE")).toEqual(
      {
        ok: false,
        code: "FILE_TYPE_NOT_ALLOWED",
      },
    );
    expect(precheckFile({ name: "a.pdf", size: 10 }, "JOURNAL_IMAGE")).toEqual({
      ok: false,
      code: "FILE_TYPE_NOT_ALLOWED",
    });
    expect(precheckFile({ name: "a.txt", size: 0 }, "DOCUMENT_FILE")).toEqual({
      ok: false,
      code: "FILE_EMPTY",
    });
    expect(
      precheckFile({ name: "a.gif", size: 10_000_001 }, "JOURNAL_IMAGE"),
    ).toEqual({
      ok: false,
      code: "FILE_TOO_LARGE",
      details: { maxBytes: 10_000_000 },
    });
    expect(
      precheckFile({ name: "Bài 1.PDF", size: 10 }, "DOCUMENT_FILE"),
    ).toMatchObject({
      ok: true,
      group: "PDF",
    });
  });
});

describe("UploadJob — single", () => {
  it("creates, PUTs the file, completes and polls until READY", async () => {
    let polls = 0;
    const { fetch, calls } = fakeFetch((call) => {
      if (call.method === "POST" && call.url === "/api/m04/uploads")
        return {
          json: {
            data: {
              uploadId: "u1",
              mode: "SINGLE",
              expiresAt: "2026-12-10T10:00:00Z",
              url: "https://store.example/put?sig=1",
            },
          },
        };
      if (call.url === "/api/m04/uploads/u1/complete")
        return { json: { data: { ...ready, status: "PROCESSING" } } };
      if (call.method === "GET" && call.url === "/api/m04/uploads/u1") {
        polls += 1;
        return {
          json: {
            data: polls < 3 ? { ...ready, status: "PROCESSING" } : ready,
          },
        };
      }
    });
    const put = vi.fn<PutBlob>(async (_url, body, { onProgress }) => {
      onProgress?.(body.size / 2);
      onProgress?.(body.size);
      return { status: 200, etag: '"abc"' };
    });
    const snapshots: UploadSnapshot[] = [];
    const job = new UploadJob(
      file(25),
      { purpose: "DOCUMENT_FILE", context: { folderId: "f1" } },
      deps(fetch, put),
      (snapshot) => snapshots.push(snapshot),
    );
    const result = await job.start();

    expect(result.phase).toBe("ready");
    expect(result.result).toEqual(ready);
    expect(calls[0]!.body).toEqual({
      purpose: "DOCUMENT_FILE",
      name: "bai-1.pdf",
      bytes: 25,
      declaredMime: "application/pdf",
      context: { folderId: "f1" },
    });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]![0]).toBe("https://store.example/put?sig=1");
    expect(put.mock.calls[0]![2].contentType).toBe("application/pdf");
    expect(calls.find((call) => call.url.endsWith("/complete"))!.body).toEqual(
      {},
    );
    expect(polls).toBe(3);
    // Tiến độ tăng dần rồi chuyển sang kiểm tra.
    const phases = snapshots.map((snapshot) => snapshot.phase);
    expect(phases).toContain("uploading");
    expect(phases).toContain("processing");
    expect(snapshots.some((snapshot) => snapshot.loaded === 12.5)).toBe(true);
  });

  it("reports a rejection code from verification", async () => {
    const { fetch } = fakeFetch((call) => {
      if (call.url === "/api/m04/uploads")
        return {
          json: {
            data: {
              uploadId: "u1",
              mode: "SINGLE",
              expiresAt: "",
              url: "https://s/p",
            },
          },
        };
      if (call.url.endsWith("/complete")) return { json: { data: null } };
      return {
        json: {
          data: {
            ...ready,
            status: "REJECTED",
            rejectionCode: "TYPE_MISMATCH",
          },
        },
      };
    });
    const job = new UploadJob(
      file(5),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, async () => ({ status: 200, etag: null })),
    );
    const result = await job.start();
    expect(result).toMatchObject({ phase: "rejected", code: "TYPE_MISMATCH" });
    expect(await job.retry()).toMatchObject({ phase: "rejected" });
  });

  it("degrades gracefully when the upload API does not exist yet", async () => {
    const { fetch, calls } = fakeFetch(() => undefined);
    const put = vi.fn<PutBlob>();
    const job = new UploadJob(
      file(5),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, put),
    );
    expect(await job.start()).toMatchObject({
      phase: "failed",
      code: "UNAVAILABLE",
    });
    expect(calls).toHaveLength(1);
    expect(put).not.toHaveBeenCalled();
  });

  it("maps server error codes (quota) to a retryable failure", async () => {
    const { fetch } = fakeFetch(() => ({
      status: 409,
      json: { error: { code: "QUOTA_EXCEEDED", details: { remaining: 0 } } },
    }));
    const job = new UploadJob(
      file(5),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, vi.fn()),
    );
    expect(await job.start()).toMatchObject({
      phase: "failed",
      code: "QUOTA_EXCEEDED",
      details: { remaining: 0 },
    });
  });

  it("retries from the failed step without re-uploading", async () => {
    let completeAttempts = 0;
    const { fetch } = fakeFetch((call) => {
      if (call.url === "/api/m04/uploads")
        return {
          json: {
            data: {
              uploadId: "u1",
              mode: "SINGLE",
              expiresAt: "",
              url: "https://s/p",
            },
          },
        };
      if (call.url.endsWith("/complete")) {
        completeAttempts += 1;
        return completeAttempts <= 3
          ? { status: 503, json: { error: { code: "UNAVAILABLE" } } }
          : { json: { data: null } };
      }
      return { json: { data: ready } };
    });
    const put = vi.fn<PutBlob>(async () => ({ status: 200, etag: null }));
    const job = new UploadJob(
      file(5),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, put),
    );
    expect(await job.start()).toMatchObject({ phase: "failed" });
    expect(await job.retry()).toMatchObject({ phase: "ready" });
    expect(put).toHaveBeenCalledTimes(1);
  });
});

describe("UploadJob — multipart", () => {
  it("uploads parts, requests more URLs, collects ETags and completes", async () => {
    const { fetch, calls } = fakeFetch((call) => {
      if (call.url === "/api/m04/uploads")
        return {
          json: {
            data: {
              uploadId: "u2",
              mode: "MULTIPART",
              expiresAt: "",
              partBytes: 10,
              partCount: 3,
              parts: [{ partNumber: 1, url: "https://s/p1" }],
            },
          },
        };
      if (call.url === "/api/m04/uploads/u2/parts") {
        const numbers = (call.body as { partNumbers: number[] }).partNumbers;
        return {
          json: {
            data: {
              parts: numbers.map((partNumber) => ({
                partNumber,
                url: `https://s/p${partNumber}?v=${calls.length}`,
              })),
            },
          },
        };
      }
      if (call.url.endsWith("/complete")) return { json: { data: null } };
      return { json: { data: { ...ready, uploadId: "u2" } } };
    });
    let expiredOnce = false;
    const put = vi.fn<PutBlob>(async (url, body) => {
      // URL phần 2 đầu tiên đã hết hạn → 403, client xin URL mới.
      if (url.startsWith("https://s/p2") && !expiredOnce) {
        expiredOnce = true;
        return { status: 403, etag: null };
      }
      const part = Number(url.match(/p(\d)/)![1]);
      expect(body.size).toBe(part === 3 ? 5 : 10);
      return { status: 200, etag: `"etag-${part}"` };
    });
    const job = new UploadJob(
      file(25),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, put),
    );
    const result = await job.start();

    expect(result.phase).toBe("ready");
    const partRequests = calls.filter((call) => call.url.endsWith("/parts"));
    expect(partRequests[0]!.body).toEqual({ partNumbers: [2, 3] });
    expect(partRequests[1]!.body).toEqual({ partNumbers: [2, 3] });
    expect(put).toHaveBeenCalledTimes(4);
    expect(calls.find((call) => call.url.endsWith("/complete"))!.body).toEqual({
      parts: [
        { partNumber: 1, etag: '"etag-1"' },
        { partNumber: 2, etag: '"etag-2"' },
        { partNumber: 3, etag: '"etag-3"' },
      ],
    });
  });

  it("fails clearly when the storage does not expose ETag", async () => {
    const { fetch } = fakeFetch((call) =>
      call.url === "/api/m04/uploads"
        ? {
            json: {
              data: {
                uploadId: "u3",
                mode: "MULTIPART",
                expiresAt: "",
                partBytes: 10,
                partCount: 1,
                parts: [{ partNumber: 1, url: "https://s/p1" }],
              },
            },
          }
        : undefined,
    );
    const job = new UploadJob(
      file(10),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, async () => ({ status: 200, etag: null })),
    );
    expect(await job.start()).toMatchObject({
      phase: "failed",
      code: "UPLOAD_FAILED",
    });
  });
});

describe("UploadJob — cancel", () => {
  it("aborts the transfer and cancels the upload on the server", async () => {
    const { fetch, calls } = fakeFetch((call) => {
      if (call.url === "/api/m04/uploads")
        return {
          json: {
            data: {
              uploadId: "u4",
              mode: "SINGLE",
              expiresAt: "",
              url: "https://s/p",
            },
          },
        };
      if (call.method === "DELETE") return { json: { data: null } };
    });
    let started!: () => void;
    const putStarted = new Promise<void>((resolve) => (started = resolve));
    let aborted = false;
    const put: PutBlob = (_url, _body, { signal }) =>
      new Promise((_resolve, reject) => {
        started();
        signal.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    const job = new UploadJob(
      file(5),
      { purpose: "DOCUMENT_FILE" },
      deps(fetch, put),
    );
    const running = job.start();
    await putStarted;
    await job.cancel();
    const result = await running;

    expect(aborted).toBe(true);
    expect(result.phase).toBe("cancelled");
    expect(calls.at(-1)).toMatchObject({
      method: "DELETE",
      url: "/api/m04/uploads/u4",
    });
    expect(calls.some((call) => call.url.endsWith("/complete"))).toBe(false);
  });
});

describe("xhrPut", () => {
  it("reports progress and reads the ETag header", async () => {
    class FakeXhr {
      static last: FakeXhr;
      upload: { onprogress?: (event: ProgressEvent) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      onabort?: () => void;
      status = 0;
      headers: Record<string, string> = {};
      sent: unknown;
      constructor() {
        FakeXhr.last = this;
      }
      open() {}
      setRequestHeader(name: string, value: string) {
        this.headers[name] = value;
      }
      getResponseHeader(name: string) {
        return name === "ETag" ? '"e1"' : null;
      }
      send(body: unknown) {
        this.sent = body;
        this.upload.onprogress?.({
          lengthComputable: true,
          loaded: 3,
        } as ProgressEvent);
        this.status = 200;
        this.onload?.();
      }
      abort() {
        this.onabort?.();
      }
    }
    const progress: number[] = [];
    const result = await xhrPut(FakeXhr as unknown as typeof XMLHttpRequest)(
      "https://s/p",
      new Blob(["abc"]),
      {
        signal: new AbortController().signal,
        contentType: "text/plain",
        onProgress: (loaded) => progress.push(loaded),
      },
    );
    expect(result).toEqual({ status: 200, etag: '"e1"' });
    expect(progress).toEqual([3]);
    expect(FakeXhr.last.headers["content-type"]).toBe("text/plain");
  });
});
