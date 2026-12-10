import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({
  // next-intl là dependency của frontend; alias để test component dùng cùng một bản.
  resolve: {
    alias: [
      {
        find: "next-intl",
        replacement: fileURLToPath(
          new URL("./frontend/node_modules/next-intl", import.meta.url),
        ),
      },
      // Component frontend dùng `next/*` và alias `@/` (frontend/tsconfig.json).
      {
        find: /^next\//,
        replacement: `${fileURLToPath(new URL("./frontend/node_modules/next/", import.meta.url))}`,
      },
      {
        find: /^@\//,
        replacement: `${fileURLToPath(new URL("./frontend/src/", import.meta.url))}`,
      },
    ],
  },
  test: {
    include: ["tests/unit/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    // Node ≥ 25 bật sẵn Web Storage: globalThis.localStorage là getter trả về
    // undefined khi thiếu --localstorage-file và che mất localStorage của jsdom.
    // Tắt bản của Node để test dùng localStorage của jsdom như trên trình duyệt.
    execArgv: ["--no-experimental-webstorage"],
  },
});
