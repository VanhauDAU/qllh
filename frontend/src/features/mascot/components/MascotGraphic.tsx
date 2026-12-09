import { memo, type CSSProperties, type Ref } from "react";
import type { PinkyLayerId } from "../assets/manifest";
import { PINKY_ID_TOKEN, PINKY_PARTS } from "../assets/pinky-parts.generated";

/** Thay token id bằng prefix riêng của instance để gradient không xung đột. */
export function namespaceMarkup(markup: string, prefix: string) {
  return markup.split(PINKY_ID_TOKEN).join(prefix);
}

function Part({ id, prefix }: { id: PinkyLayerId; prefix: string }) {
  // Asset nội bộ đã qua allowlist trong scripts/import-pinky.ts, không chứa dữ liệu người dùng.
  return (
    <g
      data-part={id}
      dangerouslySetInnerHTML={{
        __html: namespaceMarkup(PINKY_PARTS[id].markup, prefix),
      }}
    />
  );
}

/** Hiệu ứng phụ cho celebrate — tách khỏi hình học nhân vật, tự ẩn sau khi phát. */
const CONFETTI = [
  { x: 150, y: 120, dx: -70, dy: -60, r: -160, c: "#F89BBD", s: "rect" },
  { x: 200, y: 96, dx: -30, dy: -90, r: 120, c: "#FFC857", s: "star" },
  { x: 256, y: 84, dx: 4, dy: -104, r: 200, c: "#D95487", s: "dot" },
  { x: 312, y: 96, dx: 36, dy: -88, r: -140, c: "#FFD7E6", s: "rect" },
  { x: 362, y: 120, dx: 76, dy: -56, r: 160, c: "#FFC857", s: "dot" },
  { x: 120, y: 200, dx: -86, dy: -14, r: 90, c: "#FFC857", s: "rect" },
  { x: 392, y: 200, dx: 88, dy: -18, r: -90, c: "#F89BBD", s: "star" },
  { x: 176, y: 150, dx: -48, dy: -42, r: 140, c: "#D95487", s: "rect" },
  { x: 336, y: 150, dx: 52, dy: -46, r: -120, c: "#D95487", s: "dot" },
  { x: 232, y: 110, dx: -14, dy: -70, r: 80, c: "#F89BBD", s: "dot" },
] as const;

function ConfettiPiece({
  piece,
  index,
}: {
  piece: (typeof CONFETTI)[number];
  index: number;
}) {
  const style = {
    "--dx": `${piece.dx}px`,
    "--dy": `${piece.dy}px`,
    "--rot": `${piece.r}deg`,
    "--delay": `${(index % 4) * 60}ms`,
  } as CSSProperties;
  const { x, y, c } = piece;
  if (piece.s === "dot")
    return (
      <circle
        className="pk-confetti"
        style={style}
        cx={x}
        cy={y}
        r={8}
        fill={c}
      />
    );
  if (piece.s === "rect")
    return (
      <rect
        className="pk-confetti"
        style={style}
        x={x - 8}
        y={y - 4.5}
        width={16}
        height={9}
        rx={2}
        fill={c}
      />
    );
  return (
    <path
      className="pk-confetti"
      style={style}
      d={`M${x} ${y - 13}L${x + 3.6} ${y - 3.6}L${x + 13} ${y}L${x + 3.6} ${y + 3.6}L${x} ${y + 13}L${x - 3.6} ${y + 3.6}L${x - 13} ${y}L${x - 3.6} ${y - 3.6}Z`}
      fill={c}
    />
  );
}

/**
 * Rig của Pinky. Thứ tự DOM = thứ tự render gốc trong master Figma.
 * Nhóm `head` xuất hiện hai lần (mặt và mũ, vì khăn nằm giữa) — hai nhóm dùng
 * cùng keyframes nên luôn chuyển động đồng bộ. Mỗi tầng chuyển động (state, action,
 * hover, nhìn theo chuột) nằm trên một nhóm riêng để không tranh chấp transform.
 */
export const MascotGraphic = memo(function MascotGraphic({
  prefix,
  svgRef,
  effects,
}: {
  prefix: string;
  svgRef?: Ref<SVGSVGElement>;
  effects: boolean;
}) {
  const P = (id: PinkyLayerId) => <Part id={id} prefix={prefix} />;
  const head = (children: React.ReactNode) => (
    <g data-rig="head-hover">
      <g data-rig="head-fx">
        <g data-rig="head">{children}</g>
      </g>
    </g>
  );
  return (
    <svg
      ref={svgRef}
      viewBox="0 0 512 512"
      xmlns="http://www.w3.org/2000/svg"
      focusable="false"
      aria-hidden="true"
    >
      <g data-rig="root-fx">
        <g data-rig="root">
          {P("foot-left")}
          {P("foot-right")}
          <g data-rig="torso">
            {P("body")}
            <g data-rig="wing-left-fx">
              <g data-rig="wing-left">{P("wing-left")}</g>
            </g>
            <g data-rig="wing-right-fx">
              <g data-rig="wing-right">{P("wing-right")}</g>
            </g>
            <g data-rig="scarf-tail">{P("scarf-tail")}</g>
            {head(
              <>
                {P("head-base")}
                {P("face-cream")}
                <g data-rig="eye-left">
                  <g data-rig="eye-left-fx">
                    {P("eye-left-sclera")}
                    <g data-rig="pupil">{P("eye-left-pupil")}</g>
                  </g>
                </g>
                <g data-rig="eye-right">
                  {P("eye-right-sclera")}
                  <g data-rig="pupil">{P("eye-right-pupil")}</g>
                </g>
                <g data-rig="brows">{P("brows")}</g>
                {P("beak-upper")}
                {P("mouth")}
                {P("glasses")}
              </>,
            )}
            {P("scarf-collar")}
            {P("badge")}
            {head(
              <>
                {P("cap-base")}
                {P("cap-top")}
                <g data-rig="tassel">{P("tassel")}</g>
              </>,
            )}
          </g>
        </g>
      </g>
      {effects && (
        <g data-rig="effects" pointerEvents="none">
          {CONFETTI.map((piece, i) => (
            <ConfettiPiece key={i} piece={piece} index={i} />
          ))}
        </g>
      )}
    </svg>
  );
});
