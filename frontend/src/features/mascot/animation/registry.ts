import type { MascotAction, MascotState } from "../types";

export type AnimationLevel = "P0" | "P1";

export interface StateAnimation {
  level: AnimationLevel;
  /** true: lặp khi state còn hiệu lực; false: one-shot rồi trả về base. */
  loop: boolean;
  /** Thời lượng one-shot (ms), khớp keyframes trong pinky.css. */
  durationMs: number;
  /** false: chưa có asset/variant đã duyệt, hiển thị `fallback`. */
  supported: boolean;
  fallback?: MascotState;
  /** Ưu tiên trong cùng scope (đặc tả mục 5.1). */
  priority: number;
}

const p0 = (loop: boolean, durationMs: number, priority: number) =>
  ({ level: "P0", loop, durationMs, supported: true, priority }) as const;
const pending = (durationMs: number) =>
  ({
    level: "P1",
    loop: true,
    durationMs,
    supported: false,
    fallback: "idle",
    priority: 10,
  }) as const;

export const STATE_ANIMATIONS: Record<MascotState, StateAnimation> = {
  idle: p0(true, 3000, 10),
  empty: p0(true, 4000, 10),
  thinking: p0(true, 2500, 40),
  welcome: p0(false, 1500, 50),
  goodbye: p0(false, 1500, 50),
  loading: p0(true, 1600, 70),
  reminder: p0(false, 1200, 80),
  success: p0(false, 1000, 90),
  celebrate: p0(false, 1800, 90),
  error: p0(false, 700, 100),
  // P1: cần variant mắt nhắm / phụ kiện sách, bút chưa có trong Figma.
  sleeping: pending(3500),
  reading: pending(3000),
  writing: pending(2000),
};

export const ACTION_DURATIONS: Record<MascotAction, number> = {
  blink: 180,
  wink: 400,
  wave: 1500,
  head_tilt: 600,
  jump: 600,
};

export const MOTION_TOKENS = {
  easeStandard: "cubic-bezier(0.2, 0, 0, 1)",
  easeInOut: "cubic-bezier(0.45, 0, 0.55, 1)",
  pupilMaxRadius: 6,
  blinkIntervalMs: [3000, 7000] as const,
} as const;

/** State thực sự hiển thị sau khi áp fallback cho P1 chưa có asset. */
export function resolveVisualState(state: MascotState): MascotState {
  const entry = STATE_ANIMATIONS[state];
  return entry.supported ? state : (entry.fallback ?? "idle");
}

export function isTransient(state: MascotState) {
  return !STATE_ANIMATIONS[resolveVisualState(state)].loop;
}

export function transientDuration(state: MascotState) {
  return STATE_ANIMATIONS[resolveVisualState(state)].durationMs;
}

export function statePriority(state: MascotState) {
  return STATE_ANIMATIONS[state].priority;
}

/** Khoảng chớp mắt ngẫu nhiên 3–7s (jitter), nhận rng để kiểm thử. */
export function nextBlinkDelay(random: () => number = Math.random) {
  const [min, max] = MOTION_TOKENS.blinkIntervalMs;
  return Math.round(min + random() * (max - min));
}

/** Clamp vector đồng tử về bán kính tối đa (đơn vị SVG). */
export function clampGaze(
  dx: number,
  dy: number,
  max: number = MOTION_TOKENS.pupilMaxRadius,
) {
  const length = Math.hypot(dx, dy);
  if (length <= max || length === 0) return { x: dx, y: dy };
  return { x: (dx / length) * max, y: (dy / length) * max };
}
