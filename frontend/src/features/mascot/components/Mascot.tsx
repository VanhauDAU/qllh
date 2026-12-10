"use client";
import {
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import {
  ACTION_DURATIONS,
  isTransient,
  resolveVisualState,
  transientDuration,
} from "../animation/registry";
import { useMascotSound } from "../hooks/useMascotSound";
import { pokeCue } from "../sound/cues";
import { consumeFirstMeeting } from "../sound/player";
import {
  useBlink,
  useLookAt,
  useMascotVisible,
  usePrefersReducedMotion,
} from "../hooks/useMascotMotion";
import {
  MASCOT_SIZES,
  type MascotAction,
  type MascotMotion,
  type MascotSize,
  type MascotState,
} from "../types";
import { MascotGraphic } from "./MascotGraphic";

export interface MascotHandle {
  /** Phát một hiệu ứng ngắn (wave, wink, head_tilt, jump, blink) không đổi state. */
  play(action: MascotAction): void;
}

export interface MascotProps {
  state?: MascotState;
  size?: MascotSize | number;
  motion?: MascotMotion;
  /**
   * Bật nhìn theo con trỏ, nghiêng đầu khi hover (chỉ pointer fine) và cho
   * người dùng bấm vào Pinky: Pinky đáp lại bằng hiệu ứng ngắn + âm thanh.
   */
  interactive?: boolean;
  /** true (mặc định): aria-hidden. false: cần `label` làm accessible name. */
  decorative?: boolean;
  label?: string;
  className?: string;
  /** Đổi giá trị để phát lại one-shot cùng state (vd. id của event). */
  playKey?: string | number;
  /** Gọi khi one-shot (success, error, welcome…) kết thúc, kể cả khi tắt motion. */
  onAnimationEnd?: () => void;
  ref?: Ref<MascotHandle>;
}

const RAPID_WINDOW_MS = 1500;
const RAPID_POKES = 3;
/** Đã chào trong phiên trang này chưa (dùng chung mọi instance). */
let greetedInPage = false;

export function sizeToPx(size: MascotSize | number) {
  return typeof size === "number" ? size : MASCOT_SIZES[size];
}

export function Mascot({
  state = "idle",
  size = "lg",
  motion = "auto",
  interactive = false,
  decorative = true,
  label,
  className,
  playKey,
  onAnimationEnd,
  ref,
}: MascotProps) {
  const prefix = `pk${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const rootRef = useRef<HTMLSpanElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const reduced = usePrefersReducedMotion();
  const visible = useMascotVisible(rootRef);
  const px = sizeToPx(size);
  const compact = px <= 48;
  const still = motion === "none" || reduced;

  // One-shot: phát một lần cho mỗi cặp (state, playKey), sau đó hiển thị idle.
  const visual = resolveVisualState(state);
  const transient = isTransient(visual);
  const playId = `${visual}:${playKey ?? ""}`;
  const [finished, setFinished] = useState<string | null>(null);
  const endRef = useRef(onAnimationEnd);
  useEffect(() => {
    endRef.current = onAnimationEnd;
  });
  useEffect(() => {
    if (!transient) return;
    // Không phụ thuộc animationend: reduced motion vẫn kết thúc đúng.
    const timer = setTimeout(
      () => {
        setFinished(playId);
        endRef.current?.();
      },
      still ? 0 : transientDuration(visual),
    );
    return () => clearTimeout(timer);
  }, [playId, transient, visual, still]);
  const anim = transient && finished === playId ? "idle" : visual;

  // Hiệu ứng ngắn theo lệnh, tầng transform riêng (*-fx).
  const [action, setAction] = useState<MascotAction | null>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const play = useCallback(
    (next: MascotAction) => {
      if (still) return;
      clearTimeout(actionTimer.current);
      setAction(next);
      actionTimer.current = setTimeout(
        () => setAction(null),
        ACTION_DURATIONS[next],
      );
    },
    [still],
  );
  useEffect(() => () => clearTimeout(actionTimer.current), []);
  useImperativeHandle(ref, () => ({ play }), [play]);

  // Bấm vào Pinky: chào lần đầu, sau đó cười khúc khích; bấm liên tục thì "nhột".
  const { play: playSound, prefetch } = useMascotSound();
  const pokes = useRef<number[]>([]);
  const poke = useCallback(() => {
    const now = Date.now();
    pokes.current = [
      ...pokes.current.filter((t) => now - t < RAPID_WINDOW_MS),
      now,
    ];
    const cue = pokeCue(anim, {
      firstEver: consumeFirstMeeting(),
      firstInPage: !greetedInPage,
      rapid: pokes.current.length >= RAPID_POKES,
    });
    greetedInPage = true;
    play(
      cue === "meet" || cue === "greet"
        ? "wave"
        : cue === "tickle"
          ? "jump"
          : cue === "pokeThinking" || cue === "pokeEmpty"
            ? "head_tilt"
            : "wink",
    );
    void playSound(cue);
  }, [anim, play, playSound]);
  const warmUp = useCallback(() => {
    prefetch(greetedInPage ? "poke" : "greet");
    if (anim === "thinking") prefetch("pokeThinking");
    else if (anim === "empty") prefetch("pokeEmpty");
  }, [anim, prefetch]);

  const blink = useBlink(!still && visible && !compact);
  useLookAt(rootRef, svgRef, interactive && !still && visible);

  return (
    <span
      ref={rootRef}
      className={["pinky", className].filter(Boolean).join(" ")}
      style={{ "--mascot-size": `${px}px` } as CSSProperties}
      data-state={state}
      data-anim={anim}
      data-action={action ?? undefined}
      data-blink={blink === 0 ? undefined : blink % 2 ? "a" : "b"}
      data-motion={still ? "none" : "auto"}
      data-paused={visible ? undefined : "true"}
      data-compact={compact ? "true" : undefined}
      data-interactive={interactive ? "true" : undefined}
      onClick={interactive ? poke : undefined}
      onPointerEnter={interactive ? warmUp : undefined}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
    >
      <MascotGraphic
        prefix={prefix}
        svgRef={svgRef}
        effects={anim === "celebrate" && !still}
      />
    </span>
  );
}
