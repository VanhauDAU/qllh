// @vitest-environment node
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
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

  /*
   * R2/S3 thật kiểm tra checksum: URL ký sẵn mà mang CRC32 của body rỗng
   * (AAAAAA==) sẽ bị từ chối khi trình duyệt PUT tệp thật.
   */
  it("signs upload and download URLs without SDK default checksums (R2)", async () => {
    vi.resetModules();
    vi.stubEnv("S3_ENDPOINT", "https://account.r2.cloudflarestorage.com");
    vi.stubEnv("S3_PUBLIC_ENDPOINT", "");
    vi.stubEnv("S3_REGION", "auto");
    vi.stubEnv("S3_ACCESS_KEY", "test-access");
    vi.stubEnv("S3_SECRET_KEY", "test-secret");
    const { signStorageUrl } =
      await import("../../backend/services/src/storage-presign");
    const upload = new URL(
      await signStorageUrl(
        new PutObjectCommand({
          Bucket: "qllh-dev",
          Key: "quarantine/class-image/a.png",
          ContentType: "image/png",
          ContentLength: 1024,
          Metadata: { purpose: "class-image", owner: "user" },
        }),
        300,
      ),
    );
    const download = new URL(
      await signStorageUrl(
        new GetObjectCommand({ Bucket: "qllh-dev", Key: "derived/a.webp" }),
        60,
      ),
    );
    for (const url of [upload, download]) {
      expect(url.origin).toBe("https://account.r2.cloudflarestorage.com");
      const params = [...url.searchParams.keys()].map((key) =>
        key.toLowerCase(),
      );
      expect(params).not.toContain("x-amz-checksum-crc32");
      expect(params).not.toContain("x-amz-sdk-checksum-algorithm");
      expect(params.some((key) => key.startsWith("x-amz-checksum"))).toBe(
        false,
      );
      expect(url.searchParams.get("X-Amz-Expires")).toBe(
        url === upload ? "300" : "60",
      );
    }
    expect(upload.pathname).toBe("/qllh-dev/quarantine/class-image/a.png");
  });
});
