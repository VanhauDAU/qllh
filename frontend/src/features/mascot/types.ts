export const MASCOT_STATES = [
  "idle",
  "welcome",
  "loading",
  "success",
  "error",
  "empty",
  "thinking",
  "reminder",
  "celebrate",
  "reading",
  "writing",
  "sleeping",
  "goodbye",
] as const;
export type MascotState = (typeof MASCOT_STATES)[number];

/** Hiệu ứng ngắn có thể phát bất kỳ lúc nào, không đổi base state. */
export const MASCOT_ACTIONS = [
  "wave",
  "wink",
  "head_tilt",
  "jump",
  "blink",
] as const;
export type MascotAction = (typeof MASCOT_ACTIONS)[number];

export type MascotSize = "xs" | "sm" | "md" | "lg" | "xl" | "hero";

export const MASCOT_SIZES: Record<MascotSize, number> = {
  xs: 24,
  sm: 48,
  md: 96,
  lg: 160,
  xl: 240,
  hero: 320,
};

export type MascotMotion = "auto" | "none";

export interface MascotEvent {
  id: string;
  state: MascotState;
  scope: string;
  priority?: number;
  requestId?: string;
}
