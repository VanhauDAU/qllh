import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import path from "node:path";
import { config as loadEnv } from "dotenv";
loadEnv({
  path: path.join(import.meta.dirname, "../backend/.env"),
  quiet: true,
});
const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, ".."),
  transpilePackages: [
    "@qllh/ui",
    "@qllh/domain",
    "@qllh/i18n",
    "@qllh/database",
    "@qllh/services",
  ],
  serverExternalPackages: ["pg", "pg-boss", "pino", "nodemailer"],
  experimental: { serverActions: { bodySizeLimit: "26mb" } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
      {
        // Âm thanh Pinky có thư mục phiên bản (v1, v2…): cache vĩnh viễn, tải một lần.
        source: "/mascot/sounds/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        // Route tệp M04 và tệp bài tập của học viên tự đặt CSP `frame-ancestors
        // 'self'` + `no-referrer` để khung xem trước PDF/ảnh trong ứng dụng chạy
        // (thiết kế M04 8.4).
        source: "/((?!api/m04/|api/m05/me/files/).*)",
        headers: [
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};
export default createNextIntlPlugin("./src/i18n/request.ts")(config);
