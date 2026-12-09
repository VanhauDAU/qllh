// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * R2: bucket tạo sẵn, token có thể thiếu quyền tạo bucket hoặc quyền Admin
 * (đặt CORS). ensureBucket phải báo lỗi rõ ràng hoặc chỉ cảnh báo, không
 * ném lỗi SDK khó hiểu làm sập worker.
 */
function httpError(status: number) {
  return Object.assign(new Error(`HTTP ${status}`), {
    $metadata: { httpStatusCode: status },
  });
}

async function services() {
  vi.resetModules();
  vi.stubEnv("S3_ENDPOINT", "https://account.r2.cloudflarestorage.com");
  vi.stubEnv("S3_BUCKET", "qllh-dev");
  vi.stubEnv("S3_ACCESS_KEY", "test-access");
  vi.stubEnv("S3_SECRET_KEY", "test-secret");
  return import("../../backend/services/src/index");
}

function commandNames(send: { mock: { calls: unknown[][] } }) {
  return send.mock.calls.map(([command]) => command!.constructor.name);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("ensureBucket on R2", () => {
  it("applies CORS when the bucket exists and the token allows it", async () => {
    const { ensureBucket, storage } = await services();
    const send = vi.spyOn(storage, "send").mockResolvedValue({} as never);
    await expect(ensureBucket()).resolves.toEqual({ cors: "applied" });
    expect(commandNames(send)).toEqual([
      "HeadBucketCommand",
      "PutBucketCorsCommand",
    ]);
  });

  it("only warns when the token cannot set CORS", async () => {
    const { ensureBucket, logger, storage } = await services();
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.spyOn(storage, "send")
      .mockResolvedValueOnce({} as never)
      .mockRejectedValueOnce(httpError(403));
    await expect(ensureBucket()).resolves.toEqual({ cors: "skipped" });
    expect(warn).toHaveBeenCalledOnce();
  });

  it("explains a missing bucket that the token cannot create", async () => {
    const { ensureBucket, StorageSetupError, storage } = await services();
    vi.spyOn(storage, "send")
      .mockRejectedValueOnce(httpError(404))
      .mockRejectedValueOnce(httpError(403));
    const error = await ensureBucket().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(StorageSetupError);
    expect((error as Error).message).toContain('Bucket "qllh-dev"');
    expect((error as Error).message).toContain(
      "account.r2.cloudflarestorage.com",
    );
    expect((error as Error).message).not.toContain("test-secret");
  });

  it("explains denied access without leaking credentials", async () => {
    const { ensureBucket, StorageSetupError, storage } = await services();
    vi.spyOn(storage, "send").mockRejectedValueOnce(httpError(403));
    const error = await ensureBucket().catch((err: unknown) => err);
    expect(error).toBeInstanceOf(StorageSetupError);
    expect((error as Error).message).toContain("Object Read & Write");
    expect((error as Error).message).not.toMatch(/test-(access|secret)/);
  });
});
