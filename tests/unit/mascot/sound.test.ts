import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MASCOT_CLIPS,
  MASCOT_CUES,
  clipUrl,
  clipsForCue,
  feedbackCue,
  pickClip,
  pokeCue,
  type MascotClip,
  type MascotCue,
} from "../../../frontend/src/features/mascot/sound/cues";

const publicDir = join(import.meta.dirname, "../../../frontend/public");

describe("mascot sound assets", () => {
  it("ships one small optimized file per clip", () => {
    for (const clip of Object.keys(MASCOT_CLIPS) as MascotClip[]) {
      const file = join(publicDir, clipUrl(clip));
      expect(existsSync(file), clip).toBe(true);
      expect(statSync(file).size, clip).toBeLessThan(24 * 1024);
    }
  });
});

describe("mascot sound cues", () => {
  it("keeps Vietnamese speech for vi and only wordless clips elsewhere", () => {
    expect(clipsForCue("meet", "vi")).toEqual(["hello-glad"]);
    expect(clipsForCue("goodbye", "vi")).toEqual(["goodbye"]);
    expect(clipsForCue("goodbye", "zh-CN")).toEqual(["mwah"]);
    for (const cue of Object.keys(MASCOT_CUES) as MascotCue[])
      for (const clip of clipsForCue(cue, "zh-CN"))
        expect("lang" in MASCOT_CLIPS[clip], `${cue}:${clip}`).toBe(false);
    expect(clipsForCue("greet", "vi")).toContain("you-called");
    expect(clipsForCue("greet", "en")).not.toContain("you-called");
  });

  it("does not repeat the previous clip when there is a choice", () => {
    const clips = clipsForCue("poke", "vi");
    for (let i = 0; i < 20; i++)
      expect(pickClip(clips, "hihi", () => i / 20)).not.toBe("hihi");
    expect(pickClip(["phew"], "phew")).toBe("phew");
    expect(pickClip([], null)).toBeNull();
  });

  it("matches the poke reaction to Pinky's current mood", () => {
    const calm = { firstEver: false, firstInPage: false, rapid: false };
    expect(pokeCue("error", { ...calm, firstEver: true })).toBe("pokeError");
    expect(pokeCue("thinking", calm)).toBe("pokeThinking");
    expect(pokeCue("empty", calm)).toBe("pokeEmpty");
    expect(pokeCue("idle", { ...calm, firstEver: true })).toBe("meet");
    expect(pokeCue("idle", { ...calm, firstInPage: true })).toBe("greet");
    expect(pokeCue("idle", { ...calm, rapid: true })).toBe("tickle");
    expect(pokeCue("idle", calm)).toBe("poke");
  });

  it("maps confirmed feedback, with relief after an error", () => {
    expect(feedbackCue("success")).toBe("success");
    expect(feedbackCue("success", "error")).toBe("relief");
    expect(feedbackCue("celebrate")).toBe("celebrate");
    expect(feedbackCue("error")).toBe("error");
    expect(feedbackCue("loading")).toBeNull();
    expect(feedbackCue("welcome")).toBeNull();
  });
});

describe("mascot sound player", () => {
  const started: string[] = [];
  let fetchMock: ReturnType<typeof vi.fn>;

  class FakeAudioContext {
    state = "running";
    destination = {};
    resume = () => Promise.resolve();
    createGain = () => ({ gain: { value: 1 }, connect() {} });
    decodeAudioData = (data: ArrayBuffer) =>
      Promise.resolve({ duration: data.byteLength / 1000 });
    createBufferSource = () => {
      const node = {
        buffer: null as { duration: number } | null,
        onended: null,
        connect() {},
        disconnect() {},
        start() {
          started.push(String(node.buffer?.duration));
        },
        stop() {},
      };
      return node;
    };
  }

  beforeEach(() => {
    vi.resetModules();
    started.length = 0;
    const entries = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => {
        entries.set(key, String(value));
      },
      removeItem: (key: string) => {
        entries.delete(key);
      },
      clear: () => entries.clear(),
    });
    fetchMock = vi.fn(() =>
      Promise.resolve(new Response(new ArrayBuffer(1500))),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    document.documentElement.lang = "vi";
  });
  afterEach(() => vi.unstubAllGlobals());

  it("loads nothing until a cue plays, then caches the clip", async () => {
    const player =
      await import("../../../frontend/src/features/mascot/sound/player");
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(player.playMascotCue("relief")).resolves.toBe(1500);
    expect(fetchMock).toHaveBeenCalledWith(
      "/mascot/sounds/v1/phew.mp3",
      expect.objectContaining({ priority: "low" }),
    );
    await new Promise((r) => setTimeout(r, 300));
    await player.playMascotCue("relief");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(started).toHaveLength(2);
  });

  it("stays silent and fetches nothing when turned off", async () => {
    const player =
      await import("../../../frontend/src/features/mascot/sound/player");
    player.setMascotSoundEnabled(false);
    expect(player.isMascotSoundEnabled()).toBe(false);
    await expect(player.playMascotCue("success")).resolves.toBe(0);
    player.prefetchMascotCue("poke");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(started).toHaveLength(0);
  });

  it("never autoplays before the user has interacted with the page", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      userActivation: { hasBeenActive: false },
    });
    const player =
      await import("../../../frontend/src/features/mascot/sound/player");
    await expect(player.playMascotCue("success")).resolves.toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("remembers the first meeting only once per device", async () => {
    const player =
      await import("../../../frontend/src/features/mascot/sound/player");
    expect(player.consumeFirstMeeting()).toBe(true);
    expect(player.consumeFirstMeeting()).toBe(false);
  });
});
