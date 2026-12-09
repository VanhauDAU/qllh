import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { messages } from "@qllh/i18n";
import { createMascotController } from "../../../frontend/src/features/mascot/animation/controller";
import {
  STATE_ANIMATIONS,
  clampGaze,
  isTransient,
  nextBlinkDelay,
  resolveVisualState,
} from "../../../frontend/src/features/mascot/animation/registry";
import { PINKY_LAYERS } from "../../../frontend/src/features/mascot/assets/manifest";
import { PINKY_PARTS } from "../../../frontend/src/features/mascot/assets/pinky-parts.generated";
import { normalizeLayerSvg } from "../../../frontend/scripts/import-pinky";
import { MASCOT_STATES } from "../../../frontend/src/features/mascot/types";

describe("animation registry", () => {
  it("covers every state and falls back for P1 states without assets", () => {
    for (const state of MASCOT_STATES)
      expect(STATE_ANIMATIONS[state]).toBeDefined();
    expect(resolveVisualState("reading")).toBe("idle");
    expect(resolveVisualState("sleeping")).toBe("idle");
    expect(resolveVisualState("success")).toBe("success");
  });
  it("marks feedback as one-shot and loading as loop", () => {
    expect(isTransient("success")).toBe(true);
    expect(isTransient("error")).toBe(true);
    expect(isTransient("loading")).toBe(false);
    expect(isTransient("writing")).toBe(false);
  });
  it("clamps pupils to the 6-unit radius", () => {
    const g = clampGaze(30, 40);
    expect(Math.hypot(g.x, g.y)).toBeCloseTo(6);
    expect(clampGaze(2, -3)).toEqual({ x: 2, y: -3 });
  });
  it("jitters blinks between 3 and 7 seconds", () => {
    expect(nextBlinkDelay(() => 0)).toBe(3000);
    expect(nextBlinkDelay(() => 1)).toBe(7000);
  });
});

describe("mascot controller", () => {
  it("lets higher priority win and ignores lower priority in the same scope", () => {
    const c = createMascotController("attendance");
    expect(c.dispatch({ id: "1", scope: "attendance", state: "error" })).toBe(
      true,
    );
    expect(c.dispatch({ id: "2", scope: "attendance", state: "success" })).toBe(
      false,
    );
    expect(c.getSnapshot().visual).toBe("error");
    c.settle("1");
    expect(c.getSnapshot().visual).toBe("idle");
  });
  it("does not let another scope interrupt", () => {
    const c = createMascotController("schedule", "loading");
    expect(c.dispatch({ id: "e", scope: "attendance", state: "error" })).toBe(
      false,
    );
    expect(c.getSnapshot().visual).toBe("loading");
  });
  it("dedupes events by id", () => {
    const c = createMascotController("s");
    expect(c.dispatch({ id: "x", scope: "s", state: "success" })).toBe(true);
    c.settle("x");
    expect(c.dispatch({ id: "x", scope: "s", state: "success" })).toBe(false);
  });
  it("drops stale and cancelled responses", () => {
    const c = createMascotController("s");
    c.beginRequest("r1");
    c.beginRequest("r2");
    expect(
      c.dispatch({ id: "a", scope: "s", state: "success", requestId: "r1" }),
    ).toBe(false);
    expect(
      c.dispatch({ id: "b", scope: "s", state: "success", requestId: "r2" }),
    ).toBe(true);
    c.cancelRequest("r2");
    expect(c.getSnapshot().active).toBeNull();
    expect(
      c.dispatch({ id: "c", scope: "s", state: "error", requestId: "r2" }),
    ).toBe(false);
  });
  it("returns to the base state, not always idle", () => {
    const c = createMascotController("s", "empty");
    c.dispatch({ id: "w", scope: "s", state: "welcome" });
    c.settle("w");
    expect(c.getSnapshot().visual).toBe("empty");
  });
});

describe("Figma assets", () => {
  it("ships all 21 official layers from the manifest", () => {
    expect(PINKY_LAYERS).toHaveLength(21);
    for (const layer of PINKY_LAYERS)
      expect(PINKY_PARTS[layer.id].markup.length).toBeGreaterThan(50);
  });
  it("keeps the generated module in sync with the exported SVG", () => {
    const dir = join(
      import.meta.dirname,
      "../../../frontend/public/mascot/pinky/layers",
    );
    for (const layer of PINKY_LAYERS) {
      const svg = readFileSync(join(dir, `${layer.id}.svg`), "utf8");
      expect(normalizeLayerSvg(svg, layer.id)).toBe(
        PINKY_PARTS[layer.id].markup,
      );
    }
  });
  it("rejects unsafe or re-framed SVG", () => {
    const wrap = (inner: string, vb = "0 0 512 512") =>
      `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
    expect(() =>
      normalizeLayerSvg(wrap("<script>alert(1)</script>"), "t"),
    ).toThrow();
    expect(() => normalizeLayerSvg(wrap("<foreignObject/>"), "t")).toThrow();
    expect(() =>
      normalizeLayerSvg(wrap('<path d="M0 0" onclick="x()"/>'), "t"),
    ).toThrow();
    expect(() =>
      normalizeLayerSvg(wrap('<path d="M0 0"/>', "0 0 100 100"), "t"),
    ).toThrow();
  });
});

describe("mascot i18n", () => {
  it("has the same mascot keys in vi, en and zh-CN", () => {
    const flat = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) =>
        typeof v === "object" ? flat(v, `${p}${k}.`) : [`${p}${k}`],
      );
    const vi = flat(messages.vi.mascot).sort();
    expect(flat(messages["zh-CN"].mascot).sort()).toEqual(vi);
    expect(flat(messages.en.mascot).sort()).toEqual(vi);
  });
});
