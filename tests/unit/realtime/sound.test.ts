import { beforeEach, describe, expect, it, vi } from "vitest";

const played: unknown[][] = [];
vi.mock("../../../frontend/src/features/mascot/sound/player", () => ({
  playMascotCue: (...args: unknown[]) => {
    played.push(args);
    return Promise.resolve(500);
  },
}));

function stubStorage() {
  const entries = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
    clear: () => entries.clear(),
  });
  return entries;
}

describe("notification sound", () => {
  beforeEach(() => {
    vi.resetModules();
    played.length = 0;
  });

  it("plays one Pinky cue per tone on the notifications channel, spaced out", async () => {
    const sound = await import("../../../frontend/src/features/realtime/sound");
    expect(sound.playNotificationTone("important", 10_000)).toBe(true);
    expect(played[0]).toEqual(["notifyImportant", undefined, "notifications"]);
    // Trong khoảng giãn 4 giây: bỏ qua.
    expect(sound.playNotificationTone("negative", 12_000)).toBe(false);
    expect(sound.playNotificationTone("positive", 14_001)).toBe(true);
    expect(played[1]?.[0]).toBe("notifyPositive");
    expect(sound.playNotificationTone("silent", 30_000)).toBe(false);
    expect(played).toHaveLength(2);
  });

  it("uses only wordless clips so every language hears the same sound", async () => {
    const { clipsForCue, MASCOT_CLIPS } =
      await import("../../../frontend/src/features/mascot/sound/cues");
    const { NOTIFICATION_CUES } =
      await import("../../../frontend/src/features/realtime/sound");
    for (const cue of Object.values(NOTIFICATION_CUES)) {
      const vi = clipsForCue(cue, "vi");
      expect(vi.length).toBeGreaterThan(0);
      expect(clipsForCue(cue, "zh-CN")).toEqual(vi);
      for (const clip of vi) expect("lang" in MASCOT_CLIPS[clip]).toBe(false);
    }
  });
});

describe("sound preferences (per device)", () => {
  beforeEach(() => vi.resetModules());

  it("defaults to sound on and desktop notifications off", async () => {
    stubStorage();
    const prefs = await import("../../../frontend/src/features/sound/prefs");
    expect(prefs.getSoundPref("mascot")).toBe(true);
    expect(prefs.getSoundPref("notifications")).toBe(true);
    expect(prefs.getSoundPref("toasts")).toBe(true);
    expect(prefs.getSoundPref("desktop")).toBe(false);
  });

  it("keeps the existing Pinky mute switch and stores each channel separately", async () => {
    const entries = stubStorage();
    entries.set("qllh.mascot.sound", "off");
    const prefs = await import("../../../frontend/src/features/sound/prefs");
    expect(prefs.getSoundPref("mascot")).toBe(false);
    expect(prefs.getSoundPref("notifications")).toBe(true);
    const listener = vi.fn();
    const off = prefs.subscribeSoundPrefs(listener);
    prefs.setSoundPref("notifications", false);
    expect(entries.get("qllh.sound.notifications")).toBe("off");
    expect(listener).toHaveBeenCalledTimes(1);
    // Tab khác đổi cài đặt → đồng bộ qua sự kiện storage.
    window.dispatchEvent(
      new StorageEvent("storage", { key: "qllh.sound.toasts" }),
    );
    window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it("still applies a choice in the session when storage is blocked", async () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    const prefs = await import("../../../frontend/src/features/sound/prefs");
    prefs.setSoundPref("toasts", false);
    expect(prefs.getSoundPref("toasts")).toBe(false);
  });
});
