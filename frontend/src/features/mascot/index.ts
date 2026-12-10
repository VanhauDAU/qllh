export {
  Mascot,
  type MascotHandle,
  type MascotProps,
} from "./components/Mascot";
export {
  MascotLoader,
  type MascotLoaderProps,
} from "./components/MascotLoader";
export {
  MascotEmptyState,
  type MascotEmptyStateProps,
} from "./components/MascotEmptyState";
export { MascotStage, type MascotStageProps } from "./components/MascotStage";
export {
  MascotNotice,
  type MascotNoticeProps,
  type MascotNoticeVariant,
} from "./components/MascotNotice";
export { mascotStateForStatus } from "./presets";
export { MascotSoundToggle } from "./components/MascotSoundToggle";
export { useMascotSound, useMascotSoundEnabled } from "./hooks/useMascotSound";
export {
  MASCOT_CLIPS,
  MASCOT_CUES,
  type MascotClip,
  type MascotCue,
} from "./sound/cues";
export {
  MascotFeedback,
  type MascotFeedbackProps,
} from "./components/MascotFeedback";
export {
  MascotReminder,
  type MascotReminderProps,
} from "./components/MascotReminder";
export {
  createMascotController,
  type MascotController,
} from "./animation/controller";
export { STATE_ANIMATIONS, resolveVisualState } from "./animation/registry";
export { useMascotController } from "./hooks/useMascotController";
export { useDelayedLoading } from "./hooks/useDelayedLoading";
export {
  PINKY_LAYERS,
  PINKY_SOURCE,
  PINKY_PENDING_ASSETS,
} from "./assets/manifest";
export * from "./types";
