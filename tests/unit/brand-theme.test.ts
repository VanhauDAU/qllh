import { describe, expect, it } from "vitest";
import { workspaceThemeSchema } from "@qllh/domain";
import {
  BRAND_PRESETS,
  brandCss,
  brandTokens,
  contrast,
  DEFAULT_BRAND_COLOR,
} from "../../frontend/src/lib/brand-theme";

const samples = [
  ...BRAND_PRESETS.map((preset) => preset.color),
  "#ffff00",
  "#f5f5f5",
  "#000000",
  "#00ffcc",
];

describe("workspace brand theme", () => {
  it.each(samples)("keeps text readable for %s in light and dark", (color) => {
    const { light, dark } = brandTokens(color);
    for (const tokens of [light, dark]) {
      expect(
        contrast(tokens["--primary"]!, tokens["--primary-foreground"]!),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(tokens["--primary-hover"]!, tokens["--primary-foreground"]!),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrast(tokens["--accent"]!, tokens["--accent-foreground"]!),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(dark["--primary"]!, "#161e1b")).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps the hand-tuned mint palette for the default colour", () => {
    expect(brandCss(DEFAULT_BRAND_COLOR)).toBeNull();
    expect(brandCss(null)).toBeNull();
  });

  it("never emits CSS for values that are not hex colours", () => {
    expect(brandCss("red;}body{display:none")).toBeNull();
    expect(brandCss("#1d64b8")).toMatch(/^html:root\{--primary:#1d64b8;/);
  });

  it("validates and normalises the saved colour", () => {
    expect(workspaceThemeSchema.parse({ brandColor: "#1D64B8" })).toEqual({
      brandColor: "#1d64b8",
    });
    expect(workspaceThemeSchema.parse({ brandColor: null })).toEqual({
      brandColor: null,
    });
    expect(() =>
      workspaceThemeSchema.parse({ brandColor: "url(x)" }),
    ).toThrow();
  });
});
