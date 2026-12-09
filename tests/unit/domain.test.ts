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
it("keeps module message files free of overlapping keys", async () => {
  const { messageParts } = await import("@qllh/i18n");
  const seen = new Map<string, string>();
  for (const [part, locales] of Object.entries(messageParts)) {
    expect(Object.keys(locales.vi).sort()).toEqual(
      Object.keys(locales["zh-CN"]).sort(),
    );
    expect(Object.keys(locales.vi).sort()).toEqual(
      Object.keys(locales.en).sort(),
    );
    for (const key of Object.keys(locales.vi)) {
      expect(seen.get(key), `${key} in ${part}`).toBeUndefined();
      seen.set(key, part);
    }
  }
});
it("has a translated message for every M02 error code", async () => {
  const { m02ErrorCodes } = await import("@qllh/domain");
  for (const code of m02ErrorCodes)
    expect(Object.keys(messages.vi)).toContain(`err_${code}`);
});
