"use client";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";
import { clampGaze, nextBlinkDelay } from "../animation/registry";

const REDUCED = "(prefers-reduced-motion: reduce)";

function subscribeReduced(callback: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", callback);
  return () => mq.removeEventListener("change", callback);
}

export function usePrefersReducedMotion() {
  return useSyncExternalStore(
    subscribeReduced,
    () =>
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia(REDUCED).matches
        : false,
    () => false,
  );
}

/** true khi mascot đang trong viewport và tab đang hiển thị — dừng loop khi false. */
export function useMascotVisible(ref: RefObject<Element | null>) {
  const [inView, setInView] = useState(true);
  const [docVisible, setDocVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) =>
      setInView(entry?.isIntersecting ?? true),
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  useEffect(() => {
    const update = () => setDocVisible(document.visibilityState !== "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return inView && docVisible;
}

/**
 * Chớp mắt tự nhiên mỗi 3–7s (có jitter). Trả về một số đếm tăng dần;
 * component đổi `data-blink` theo số này để CSS phát lại keyframes 180ms.
 */
export function useBlink(enabled: boolean) {
  const [blink, setBlink] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(() => {
        setBlink((n) => n + 1);
        schedule();
      }, nextBlinkDelay());
    };
    schedule();
    return () => clearTimeout(timer);
  }, [enabled]);
  return blink;
}

/**
 * Đồng tử nhìn theo con trỏ trong vùng chứa mascot (không theo dõi toàn trang,
 * không lưu dữ liệu pointer). Gom cập nhật bằng requestAnimationFrame, clamp 6 đơn vị
 * SVG, về (0,0) khi rời vùng. Ghi trực tiếp CSS variable để không re-render React.
 */
export function useLookAt(
  rootRef: RefObject<HTMLElement | null>,
  svgRef: RefObject<SVGSVGElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const root = rootRef.current;
    const svg = svgRef.current;
    // Vùng theo dõi: phần tử gần nhất có data-mascot-area, mặc định là cha trực tiếp.
    const area =
      root?.closest<HTMLElement>("[data-mascot-area]") ?? root?.parentElement;
    if (!enabled || !root || !svg || !area) return;
    if (window.matchMedia && !window.matchMedia("(pointer: fine)").matches)
      return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const apply = (x: number, y: number) => {
      root.style.setProperty("--pk-look-x", `${x.toFixed(2)}px`);
      root.style.setProperty("--pk-look-y", `${y.toFixed(2)}px`);
    };
    const update = () => {
      frame = 0;
      if (!last) return;
      const ctm = svg.getScreenCTM?.();
      if (!ctm) return;
      const point = new DOMPoint(last.clientX, last.clientY).matrixTransform(
        ctm.inverse(),
      );
      // Tâm giữa hai mắt (184/328, 223); chia 12 để chuyển động mềm, rồi clamp.
      const gaze = clampGaze((point.x - 256) / 12, (point.y - 223) / 12);
      apply(gaze.x, gaze.y);
    };
    const onMove = (event: PointerEvent) => {
      last = event;
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onLeave = () => {
      last = null;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      apply(0, 0);
    };
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    return () => {
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
      if (frame) cancelAnimationFrame(frame);
      root.style.removeProperty("--pk-look-x");
      root.style.removeProperty("--pk-look-y");
    };
  }, [rootRef, svgRef, enabled]);
}
