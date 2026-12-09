// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * Docker local: web gọi kho qua http://storage:9000 nhưng trình duyệt trên máy
 * chỉ mở được http://localhost:9000. Signed URL phải ký bằng địa chỉ công khai
 * (chữ ký SigV4 gắn host); R2 để trống S3_PUBLIC_ENDPOINT thì dùng S3_ENDPOINT.
 */
async function signedHost(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  const { presignStorage } =
    await import("../../backend/services/src/storage-presign");
  // Client chỉ để ký URL: host của nó là host nằm trong chữ ký SigV4.
  const endpoint = await presignStorage.config.endpoint!();
  return new URL(
    `${endpoint.protocol}//${endpoint.hostname}${endpoint.port ? `:${endpoint.port}` : ""}`,
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("M02 storage public endpoint", () => {
  it("signs browser URLs with S3_PUBLIC_ENDPOINT when the server uses an internal host", async () => {
    const url = await signedHost({
      S3_ENDPOINT: "http://storage:9000",
      S3_PUBLIC_ENDPOINT: "http://localhost:9000",
      S3_ACCESS_KEY: "test-access",
      S3_SECRET_KEY: "test-secret",
    });
    expect(url.origin).toBe("http://localhost:9000");
  });

  it("falls back to S3_ENDPOINT (R2 Standard) when no public endpoint is set", async () => {
    const url = await signedHost({
      S3_ENDPOINT: "https://account.r2.cloudflarestorage.com",
      S3_PUBLIC_ENDPOINT: "",
      S3_ACCESS_KEY: "test-access",
      S3_SECRET_KEY: "test-secret",
    });
    expect(url.origin).toBe("https://account.r2.cloudflarestorage.com");
  });
});
