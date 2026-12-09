// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

/*
 * ADR 0005: production chạy không có ClamAV chỉ khi đặt tường minh
 * VIRUS_SCANNER=none. Thiếu biến hoặc giá trị lạ đều coi là có máy quét.
 */
async function services(scanner?: string) {
  vi.resetModules();
  vi.stubEnv("S3_ENDPOINT", "https://account.r2.cloudflarestorage.com");
  vi.stubEnv("S3_BUCKET", "qllh-test");
  vi.stubEnv("S3_ACCESS_KEY", "test-access");
  vi.stubEnv("S3_SECRET_KEY", "test-secret");
  if (scanner !== undefined) vi.stubEnv("VIRUS_SCANNER", scanner);
  return import("../../backend/services/src/index");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("VIRUS_SCANNER deployment mode", () => {
  it.each([undefined, "", "clamav", "off", "no"])(
    "keeps the scanner deployed for %s",
    async (value) => {
      const { isScannerDeployed } = await services(value);
      expect(isScannerDeployed()).toBe(true);
    },
  );

  it.each(["none", " NONE "])("disables scanning for %s", async (value) => {
    const { isScannerDeployed, isVirusScanEnabled, getScannerStatus } =
      await services(value);
    expect(isScannerDeployed()).toBe(false);
    await expect(isVirusScanEnabled()).resolves.toBe(false);
    await expect(getScannerStatus()).resolves.toBe("not_deployed");
  });
});
