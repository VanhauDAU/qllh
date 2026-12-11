"use client";
import { useId } from "react";
import type { FeedbackRating } from "@qllh/domain/client";

/**
 * Bốn khuôn mặt nhiều màu cho 4 mức cảm xúc (Q02), vẽ tay bằng SVG — không
 * thêm thư viện. Mắt có lớp `fb-eye` để chớp, miệng `fb-mouth` (rating-motion.css).
 */
type FaceProps = { className?: string };

const PALETTE: Record<
  FeedbackRating,
  { light: string; base: string; edge: string; ink: string }
> = {
  NEEDS_EFFORT: {
    light: "#ffd8a8",
    base: "#fb923c",
    edge: "#ea580c",
    ink: "#7c2d12",
  },
  OK: { light: "#bae6fd", base: "#38bdf8", edge: "#0284c7", ink: "#0c4a6e" },
  GREAT: {
    light: "#bbf7d0",
    base: "#34d399",
    edge: "#059669",
    ink: "#064e3b",
  },
  EXCELLENT: {
    light: "#ede9fe",
    base: "#a78bfa",
    edge: "#7c3aed",
    ink: "#3b0764",
  },
};

/** Điểm của ngôi sao 5 cánh quanh (cx, cy). */
function star(cx: number, cy: number, outer: number, inner: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const a = (Math.PI / 5) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`;
  }).join(" ");
}

function Face({
  rating,
  className,
  children,
}: FaceProps & { rating: FeedbackRating; children: React.ReactNode }) {
  const id = useId();
  const c = PALETTE[rating];
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden
      focusable="false"
      className={className}
    >
      <defs>
        <radialGradient id={`${id}-g`} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor={c.light} />
          <stop offset="55%" stopColor={c.base} />
          <stop offset="100%" stopColor={c.edge} />
        </radialGradient>
      </defs>
      <circle cx="24" cy="25" r="19.5" fill={`url(#${id}-g)`} />
      <ellipse
        cx="17"
        cy="12.5"
        rx="6"
        ry="3"
        fill="#fff"
        opacity="0.45"
        transform="rotate(-25 17 12.5)"
      />
      <g stroke={c.ink} fill={c.ink} strokeLinecap="round">
        {children}
      </g>
    </svg>
  );
}

const cheeks = (
  <g stroke="none" fill="#fb7185" opacity="0.45">
    <ellipse cx="12.5" cy="29" rx="3.2" ry="2" />
    <ellipse cx="35.5" cy="29" rx="3.2" ry="2" />
  </g>
);

/** Cần cố gắng: lông mày lo lắng, miệng gợn, giọt mồ hôi — "cố lên nào". */
export function FaceNeedsEffort({ className }: FaceProps) {
  return (
    <Face rating="NEEDS_EFFORT" className={className}>
      <path
        d="M12.5 16.5 L19 18.5 M35.5 16.5 L29 18.5"
        fill="none"
        strokeWidth="2"
      />
      <ellipse className="fb-eye" cx="17.5" cy="23.5" rx="2.2" ry="3" />
      <ellipse className="fb-eye" cx="30.5" cy="23.5" rx="2.2" ry="3" />
      <path
        className="fb-mouth"
        d="M16.5 34 q3.75 -3 7.5 0 t7.5 0"
        fill="none"
        strokeWidth="2.2"
      />
      <path
        d="M39.5 9 c0 0 -3.6 4.3 -3.6 6.6 a3.6 3.6 0 0 0 7.2 0 c0 -2.3 -3.6 -6.6 -3.6 -6.6z"
        fill="#60a5fa"
        stroke="#fff"
        strokeWidth="1.2"
      />
    </Face>
  );
}

/** Ổn: mắt tròn, nụ cười hiền. */
export function FaceOk({ className }: FaceProps) {
  return (
    <Face rating="OK" className={className}>
      <ellipse className="fb-eye" cx="17.5" cy="22" rx="2.3" ry="3.2" />
      <ellipse className="fb-eye" cx="30.5" cy="22" rx="2.3" ry="3.2" />
      <path
        className="fb-mouth"
        d="M16 30.5 q8 6.5 16 0"
        fill="none"
        strokeWidth="2.4"
      />
      {cheeks}
    </Face>
  );
}

/** Rất tốt: mắt cười híp, miệng cười to, má hồng. */
export function FaceGreat({ className }: FaceProps) {
  return (
    <Face rating="GREAT" className={className}>
      <path
        className="fb-eye"
        d="M13.5 23 q4 -5 8 0 M26.5 23 q4 -5 8 0"
        fill="none"
        strokeWidth="2.4"
      />
      <path
        className="fb-mouth"
        d="M14.5 28 h19 q-0.8 9.5 -9.5 9.5 q-8.7 0 -9.5 -9.5z"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path
        d="M19 34.2 q5 -3.4 10 0 q-1.8 3.2 -5 3.2 q-3.2 0 -5 -3.2z"
        fill="#fb7185"
        stroke="none"
      />
      {cheeks}
    </Face>
  );
}

/** Xuất sắc: mắt ngôi sao vàng, cười rạng rỡ, lấp lánh xung quanh. */
export function FaceExcellent({ className }: FaceProps) {
  return (
    <Face rating="EXCELLENT" className={className}>
      <polygon
        className="fb-eye"
        points={star(17, 22, 5, 2.2)}
        fill="#fbbf24"
        stroke="#d97706"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <polygon
        className="fb-eye"
        points={star(31, 22, 5, 2.2)}
        fill="#fbbf24"
        stroke="#d97706"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
      <path
        className="fb-mouth"
        d="M14 28.5 h20 q-1 9.5 -10 9.5 q-9 0 -10 -9.5z"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      <path d="M16.5 29.5 h15 v2 h-15z" fill="#fff" stroke="none" />
      {cheeks}
      <g className="fb-twinkle" stroke="none" fill="#fbbf24">
        <polygon points={star(6, 8, 3.2, 1.2)} />
        <polygon points={star(43, 37, 2.6, 1)} />
        <polygon points={star(42, 7, 2, 0.8)} />
      </g>
    </Face>
  );
}

export const RATING_FACE: Record<
  FeedbackRating,
  (props: FaceProps) => React.ReactElement
> = {
  NEEDS_EFFORT: FaceNeedsEffort,
  OK: FaceOk,
  GREAT: FaceGreat,
  EXCELLENT: FaceExcellent,
};
