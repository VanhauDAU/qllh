import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({
  // next-intl là dependency của frontend; alias để test component dùng cùng một bản.
  resolve: {
    alias: {
      "next-intl": fileURLToPath(
        new URL("./frontend/node_modules/next-intl", import.meta.url),
      ),
    },
  },
  test: { include: ["tests/unit/**/*.test.{ts,tsx}"], environment: "jsdom" },
});
