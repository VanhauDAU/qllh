/**
 * Manifest của Pinky (粉粉). Nguồn đồ họa duy nhất: file Figma bên dưới.
 * Không tự vẽ hoặc thay thế asset. `status` phản ánh asset đã nằm trong repo hay chưa;
 * file `pinky-parts.generated.ts` do `pnpm mascot:import` sinh ra mới là nguồn thật.
 */
export const PINKY_SOURCE = {
  version: "1.0.0",
  figmaFileKey: "qKaqvKE8Dfehl38kfG6Y6Q",
  masterNode: "7:126",
  libraryNode: "7:2",
  previewNode: "7:228",
  viewBox: "0 0 512 512",
  canvas: 512,
} as const;

export const PINKY_LAYERS = [
  { id: "foot-left", node: "7:25", pivot: [205, 430] },
  { id: "foot-right", node: "7:31", pivot: [307, 430] },
  { id: "body", node: "7:37", pivot: [256, 320] },
  { id: "wing-left", node: "7:42", pivot: [151, 324] },
  { id: "wing-right", node: "7:47", pivot: [361, 324] },
  { id: "scarf-tail", node: "7:53", pivot: [176, 309] },
  { id: "head-base", node: "7:57", pivot: [256, 300] },
  { id: "face-cream", node: "7:62", pivot: [256, 230] },
  { id: "eye-left-sclera", node: "7:67", pivot: [184, 221] },
  { id: "eye-left-pupil", node: "7:70", pivot: [184, 225] },
  { id: "eye-right-sclera", node: "7:76", pivot: [328, 221] },
  { id: "eye-right-pupil", node: "7:79", pivot: [328, 225] },
  { id: "brows", node: "7:85", pivot: [256, 170] },
  { id: "beak-upper", node: "7:88", pivot: [256, 242] },
  { id: "mouth", node: "7:91", pivot: [256, 260] },
  { id: "glasses", node: "7:95", pivot: [256, 221] },
  { id: "scarf-collar", node: "7:102", pivot: [256, 310] },
  { id: "badge", node: "7:106", pivot: [256, 334] },
  { id: "cap-base", node: "7:111", pivot: [256, 122] },
  { id: "cap-top", node: "7:115", pivot: [256, 65] },
  { id: "tassel", node: "7:120", pivot: [104, 84] },
] as const;

export type PinkyLayerId = (typeof PINKY_LAYERS)[number]["id"];

/** Pivot của các nhóm rig (không phải layer). Cần QA với hình học thực tế. */
export const PINKY_RIG_PIVOTS = {
  root: [256, 470],
  torso: [256, 440],
  head: [256, 300],
  "eye-left": [184, 221],
  "eye-right": [328, 221],
} as const;

/** Asset/variant chưa có thiết kế duyệt — không được tự bịa. */
export const PINKY_PENDING_ASSETS = [
  "static/pinky-default.webp (raster fallback)",
  "eyelid variant (blink chính thức)",
  "sad/surprised expression variants",
  "accessories: book, pen, laptop, bell, diploma",
  "animated/pinky.riv (Rive rig)",
] as const;
