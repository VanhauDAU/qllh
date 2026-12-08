import { expect, it } from "vitest";
import { resolveTheme, localeSchema } from "@qllh/domain";
import { messages } from "@qllh/i18n";
it("keeps both translations complete", () => {
  expect(Object.keys(messages.vi).sort()).toEqual(
    Object.keys(messages["zh-CN"]).sort(),
  );
  expect(Object.keys(messages.vi).sort()).toEqual(
    Object.keys(messages.en).sort(),
  );
});
it("accepts only supported locales", () => {
  expect(localeSchema.safeParse("zh-CN").success).toBe(true);
  expect(localeSchema.safeParse("en").success).toBe(true);
});
it("follows the device only in system mode", () => {
  expect(resolveTheme("system", true)).toBe("dark");
  expect(resolveTheme("system", false)).toBe("light");
  expect(resolveTheme("light", true)).toBe("light");
  expect(resolveTheme("dark", false)).toBe("dark");
});
