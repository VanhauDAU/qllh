// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "../../frontend/src/proxy";
import { GET as completeMeet } from "../../frontend/src/app/api/integrations/google/callback/route";

const apex = "https://qllh.example";

function visit(url: string, method = "GET") {
  const { host, pathname, search } = new URL(url);
  // Next standalone nhận URL nội bộ và Host do Caddy chuyển tiếp.
  return proxy(
    new NextRequest(`http://localhost:3000${pathname}${search}`, {
      method,
      headers: { host },
    }),
  );
}

describe("định tuyến ba cổng qua tên miền con", () => {
  beforeEach(() => {
    vi.stubEnv("BETTER_AUTH_URL", apex);
    vi.stubEnv("PORTAL_SUBDOMAINS", "true");
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each(["giaovien", "admin", "hocvien"])(
    "chuyển đường dẫn gốc của %s sang tên miền con và mở trang tương ứng",
    (portal) => {
      const origin = `https://${portal}.qllh.example`;
      expect(visit(`${apex}/${portal}`)?.headers.get("location")).toBe(
        `${origin}/`,
      );
      expect(visit(`${origin}/`)?.headers.get("x-middleware-rewrite")).toBe(
        `http://localhost:3000/${portal}`,
      );
    },
  );

  it("giữ query khi chuyển link sâu cũ và rewrite Server Action ở URL mới", () => {
    const path = "/lop-hoc/abc?tab=lich&buoi=123";
    const url = `https://giaovien.qllh.example${path}`;
    expect(visit(`${apex}/giaovien${path}`)?.headers.get("location")).toBe(url);
    expect(visit(url, "POST")?.headers.get("x-middleware-rewrite")).toBe(
      `http://localhost:3000/giaovien${path}`,
    );
    expect(visit(`${apex}/giaovien${path}`, "POST")).toBeUndefined();
  });

  it("giữ đăng nhập trên domain gốc và mở TOTP trên cổng Admin", () => {
    const origin = "https://admin.qllh.example";
    expect(
      visit(`${origin}/login?error=expired`)?.headers.get("location"),
    ).toBe(`${apex}/login?error=expired`);
    expect(
      visit(`${origin}/two-factor/setup`)?.headers.get("x-middleware-rewrite"),
    ).toBe("http://localhost:3000/admin/two-factor/setup");
  });

  it("giữ trang tuyển sinh công khai và bỏ qua host ngoài cấu hình", () => {
    expect(
      visit("https://hocvien.qllh.example/don-dang-ky/truy-cap"),
    ).toBeUndefined();
    expect(
      visit("https://giaovien.qllh.example/trung-tam/lop/ABC"),
    ).toBeUndefined();
    expect(visit("https://unknown.qllh.example/admin")).toBeUndefined();
  });

  it("chuyển callback Google Meet từ domain đã đăng ký về cổng giáo viên", async () => {
    const path = "/api/integrations/google/callback?state=test&code=fake";
    const result = await completeMeet(
      new Request(`http://localhost:3000${path}`, {
        headers: { host: "qllh.example" },
      }),
    );
    expect(result.status).toBe(303);
    expect(result.headers.get("location")).toBe(
      `https://giaovien.qllh.example${path}`,
    );
    expect(result.headers.get("cache-control")).toBe("no-store");
  });

  it("giữ URL hiện tại khi chưa bật biến môi trường", () => {
    vi.stubEnv("PORTAL_SUBDOMAINS", "false");
    expect(visit(`${apex}/giaovien`)).toBeUndefined();
  });
});
