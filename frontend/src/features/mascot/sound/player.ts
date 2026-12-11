"use client";
import {
  getSoundPref,
  setSoundPref,
  subscribeSoundPrefs,
} from "../../sound/prefs";
import {
  clipUrl,
  clipsForCue,
  pickClip,
  type MascotClip,
  type MascotCue,
} from "./cues";

/**
 * Bộ phát âm thanh Pinky — một "giọng" dùng chung cho cả trang.
 * - Không tải gì khi trang mở: tệp chỉ được fetch khi sắp/đang cần (hover, bấm,
 *   phản hồi), ưu tiên thấp, cache theo URL; giải mã một lần rồi giữ AudioBuffer.
 * - AudioContext chỉ tạo ở lần tương tác đầu tiên (chính sách autoplay), không
 *   tạo nếu người dùng đã tắt âm thanh.
 * - Pinky chỉ có một cái miệng: clip mới dừng clip đang phát.
 * - Tab ẩn, đang tắt âm thanh hoặc trình duyệt không hỗ trợ: im lặng, không lỗi.
 */

const MET_KEY = "qllh.mascot.met";
const VOLUME = 0.7;
const MIN_GAP_MS = 250;

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let gain: GainNode | null = null;
let current: AudioBufferSourceNode | null = null;
let lastClip: MascotClip | null = null;
let lastStart = -Infinity;
let armed = false;
const bytes = new Map<MascotClip, Promise<ArrayBuffer | null>>();
const buffers = new Map<MascotClip, Promise<AudioBuffer | null>>();

// ---- Tùy chọn bật/tắt (features/sound/prefs: lưu trên thiết bị, đồng bộ tab) ----

/**
 * Kênh phát: `mascot` = Pinky phản hồi thao tác; `notifications` = Pinky báo
 * thông báo realtime (ADR 0012). Mỗi kênh có công tắc riêng, chung một giọng.
 */
export type MascotSoundChannel = "mascot" | "notifications";

function readEnabled(channel: MascotSoundChannel = "mascot") {
  return getSoundPref(channel);
}

/** Có kênh nào đang bật không (để quyết định mở khóa AudioContext). */
function anyChannelEnabled() {
  return readEnabled("mascot") || readEnabled("notifications");
}

export function isMascotSoundEnabled() {
  return typeof window !== "undefined" && readEnabled();
}

export function setMascotSoundEnabled(enabled: boolean) {
  setSoundPref("mascot", enabled);
  if (!enabled) stopMascotSound();
}

export function subscribeMascotSound(listener: () => void) {
  return subscribeSoundPrefs(listener);
}

/** Lần đầu gặp Pinky trên thiết bị này (đánh dấu ngay khi đọc). */
export function consumeFirstMeeting() {
  try {
    if (localStorage.getItem(MET_KEY)) return false;
    localStorage.setItem(MET_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

// ---- Audio runtime ----

function getContext(): Ctx | null {
  if (ctx) return ctx;
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor({ latencyHint: "interactive" });
  } catch {
    return null;
  }
  gain = ctx.createGain();
  gain.gain.value = VOLUME;
  gain.connect(ctx.destination);
  return ctx;
}

/**
 * Mở khóa audio ở lần tương tác đầu tiên của người dùng (một lần cho cả trang).
 * Rẻ: chỉ gắn listener, không tạo AudioContext cho tới khi người dùng chạm/gõ.
 */
export function armMascotAudio() {
  if (armed || typeof window === "undefined") return;
  armed = true;
  const events = ["pointerdown", "keydown", "touchend"] as const;
  const unlock = () => {
    if (!anyChannelEnabled()) return; // giữ listener: người dùng có thể bật lại sau
    const audio = getContext();
    if (audio?.state === "suspended") void audio.resume().catch(() => {});
    events.forEach((e) => window.removeEventListener(e, unlock, true));
  };
  events.forEach((e) =>
    window.addEventListener(e, unlock, { capture: true, passive: true }),
  );
}

function fetchClip(clip: MascotClip) {
  let pending = bytes.get(clip);
  if (!pending) {
    pending = fetch(clipUrl(clip), { priority: "low" } as RequestInit)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    bytes.set(clip, pending);
    // Lỗi mạng: cho phép thử lại lần sau.
    void pending.then((data) => data || bytes.delete(clip));
  }
  return pending;
}

function decodeClip(audio: Ctx, clip: MascotClip) {
  let pending = buffers.get(clip);
  if (!pending) {
    pending = fetchClip(clip).then((data) =>
      // slice: decodeAudioData chiếm (detach) ArrayBuffer.
      data ? audio.decodeAudioData(data.slice(0)).catch(() => null) : null,
    );
    buffers.set(clip, pending);
    void pending.then((buffer) => buffer || buffers.delete(clip));
  }
  return pending;
}

/** Người dùng đã từng tương tác với trang (sticky activation) chưa. */
function hasUserActivation() {
  const activation = (
    navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }
  ).userActivation;
  // Trình duyệt chưa hỗ trợ API: dựa vào trạng thái AudioContext ở dưới.
  return activation ? activation.hasBeenActive : true;
}

/** Ngôn ngữ giao diện hiện tại (<html lang> do layout gốc đặt theo next-intl). */
function pageLocale() {
  return document.documentElement.lang || "vi";
}

/** Tải trước (không giải mã) các clip của một ngữ cảnh — gọi khi hover/mở menu. */
export function prefetchMascotCue(
  cue: MascotCue,
  locale = pageLocale(),
  channel: MascotSoundChannel = "mascot",
) {
  if (!readEnabled(channel)) return;
  for (const clip of clipsForCue(cue, locale)) void fetchClip(clip);
}

export function stopMascotSound() {
  try {
    current?.stop();
  } catch {
    // đã dừng
  }
  current = null;
}

/**
 * Phát một ngữ cảnh. Trả về thời lượng (ms) của clip được phát, 0 nếu im lặng —
 * để caller (vd. đăng xuất) có thể chờ câu nói kết thúc.
 */
export async function playMascotCue(
  cue: MascotCue,
  locale = pageLocale(),
  channel: MascotSoundChannel = "mascot",
): Promise<number> {
  if (typeof window === "undefined" || !readEnabled(channel)) return 0;
  if (document.visibilityState === "hidden") return 0;
  const now = performance.now();
  if (now - lastStart < MIN_GAP_MS) return 0;
  // Không bao giờ tự phát khi trang vừa mở: chưa tương tác thì không tải, không phát.
  if (!hasUserActivation()) return 0;
  const clip = pickClip(clipsForCue(cue, locale), lastClip);
  if (!clip) return 0;
  const audio = getContext();
  if (!audio || !gain) return 0;
  lastStart = now;
  lastClip = clip;
  if (audio.state === "suspended") {
    // Chưa có tương tác thì resume() có thể treo mãi (Chrome): chờ tối đa 150 ms
    // rồi im lặng, để caller (vd. đăng xuất) không bao giờ bị chặn.
    await Promise.race([
      audio.resume().catch(() => {}),
      new Promise((r) => setTimeout(r, 150)),
    ]);
    if ((audio.state as AudioContextState) !== "running") return 0;
  }
  const buffer = await decodeClip(audio, clip);
  // Clip khác đã được yêu cầu trong lúc tải, hoặc người dùng vừa tắt âm thanh.
  if (
    !buffer ||
    lastClip !== clip ||
    lastStart !== now ||
    !readEnabled(channel)
  )
    return 0;
  stopMascotSound();
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  source.onended = () => {
    if (current === source) current = null;
    source.disconnect();
  };
  source.start();
  current = source;
  return Math.round(buffer.duration * 1000);
}
