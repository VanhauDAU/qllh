import type { MascotState } from "../types";

/**
 * Âm thanh Pinky: tệp đã tối ưu (pnpm mascot:sounds) ở public/mascot/sounds/v1.
 * `lang: "vi"` là câu có lời tiếng Việt — chỉ phát khi giao diện tiếng Việt;
 * ngôn ngữ khác chỉ nghe tiếng cảm thán không lời để không lệch ngữ cảnh.
 */
export const MASCOT_SOUND_BASE = "/mascot/sounds/v1";

export const MASCOT_CLIPS = {
  hello: { lang: "vi" },
  "hello-glad": { lang: "vi" },
  "can-i-help": { lang: "vi" },
  "you-called": { lang: "vi" },
  ticklish: { lang: "vi" },
  goodbye: { lang: "vi" },
  hmm: {},
  huh: {},
  oh: {},
  aha: {},
  woohoo: {},
  yeah: {},
  wow: {},
  hihi: {},
  hehe: {},
  hahaha: {},
  mwah: {},
  mhm: {},
  yay: {},
  phew: {},
  aww: {},
  oops: {},
} as const satisfies Record<string, { lang?: "vi" }>;

export type MascotClip = keyof typeof MASCOT_CLIPS;

/**
 * Ngữ cảnh phát âm thanh. Chỉ phát sau thao tác của người dùng (bấm Pinky, lưu,
 * đăng xuất…), không tự phát khi tải trang (đặc tả mascot mục 9).
 */
export const MASCOT_CUES = {
  /** Lần đầu tiên người dùng bấm vào Pinky trên thiết bị này. */
  meet: ["hello-glad", "hihi"],
  /** Lần bấm đầu tiên trong phiên trang. */
  greet: ["hello", "you-called", "can-i-help", "oh", "hihi"],
  /** Bấm tiếp khi Pinky đang bình thường. */
  poke: ["hihi", "hehe", "mwah", "mhm"],
  /** Bấm liên tục (cù). */
  tickle: ["ticklish", "hahaha"],
  /** Bấm khi Pinky đang suy nghĩ (không tìm thấy, sắp ra mắt…). */
  pokeThinking: ["hmm", "huh", "aha"],
  /** Bấm khi Pinky đứng cạnh dữ liệu rỗng. */
  pokeEmpty: ["oh", "huh"],
  /** Bấm khi Pinky đang báo lỗi. */
  pokeError: ["aww"],
  /** Thao tác đã được server xác nhận. */
  success: ["yay", "mhm"],
  /** Cột mốc lớn (hoàn thành khóa học…). */
  celebrate: ["woohoo", "yeah", "wow"],
  /** Thao tác thất bại thật. */
  error: ["oops", "aww"],
  /** Thành công ngay sau một lần lỗi (thử lại được). */
  relief: ["phew"],
  /** Đăng xuất. */
  goodbye: ["goodbye", "mwah"],
  // Thông báo realtime (ADR 0012): chỉ tiếng cảm thán không lời để hợp mọi
  // ngôn ngữ và không "nói" sai ngữ cảnh của thông báo.
  /** Thông báo thường (tài liệu mới, nhật ký, lịch được công bố…). */
  notifyInfo: ["oh", "mhm"],
  /** Cần chú ý ngay (đơn mới, báo vắng mới, buổi học sắp bắt đầu, đổi/hủy lịch). */
  notifyImportant: ["aha", "wow"],
  /** Tin vui (được duyệt, nhận lời mời…). */
  notifyPositive: ["yay", "woohoo", "yeah"],
  /** Tin không vui hoặc lỗi (bị từ chối, tệp lỗi, sắp hết dung lượng…). */
  notifyNegative: ["aww", "oops", "hmm"],
} as const satisfies Record<string, readonly MascotClip[]>;

export type MascotCue = keyof typeof MASCOT_CUES;

export function clipUrl(clip: MascotClip) {
  return `${MASCOT_SOUND_BASE}/${clip}.mp3`;
}

/** Các clip hợp ngôn ngữ giao diện; rỗng nghĩa là im lặng. */
export function clipsForCue(cue: MascotCue, locale: string): MascotClip[] {
  const vi = locale === "vi" || locale.startsWith("vi-");
  const clips: readonly MascotClip[] = MASCOT_CUES[cue];
  const allowed = clips.filter((clip) => vi || !("lang" in MASCOT_CLIPS[clip]));
  // Câu có lời đứng đầu danh sách là lựa chọn chính cho tiếng Việt (meet, goodbye).
  return cue === "meet" || cue === "goodbye" ? allowed.slice(0, 1) : allowed;
}

/** Chọn ngẫu nhiên nhưng không lặp lại clip vừa phát nếu còn lựa chọn khác. */
export function pickClip(
  clips: readonly MascotClip[],
  last: MascotClip | null,
  random: () => number = Math.random,
): MascotClip | null {
  if (!clips.length) return null;
  const pool = clips.length > 1 ? clips.filter((c) => c !== last) : clips;
  return pool[Math.floor(random() * pool.length)] ?? pool[0]!;
}

/** Ngữ cảnh khi người dùng bấm vào Pinky, theo trạng thái đang hiển thị. */
export function pokeCue(
  state: MascotState,
  {
    firstEver,
    firstInPage,
    rapid,
  }: {
    firstEver: boolean;
    firstInPage: boolean;
    rapid: boolean;
  },
): MascotCue {
  if (state === "error") return "pokeError";
  if (state === "thinking") return "pokeThinking";
  if (state === "empty") return "pokeEmpty";
  if (firstEver) return "meet";
  if (firstInPage) return "greet";
  return rapid ? "tickle" : "poke";
}

/** Âm thanh cho phản hồi một lần của Pinky (MascotFeedback, MascotStage). */
export function feedbackCue(
  state: MascotState,
  previous?: MascotState,
): MascotCue | null {
  if (state === "success") return previous === "error" ? "relief" : "success";
  if (state === "celebrate") return "celebrate";
  if (state === "error") return "error";
  return null;
}
