import type { CSSProperties } from "react";
import { cn } from "@qllh/ui/lib/utils";

/**
 * Bảng màu thân nhân vật. Màu tươi, đủ sáng để mắt tối nổi rõ ở cả giao diện
 * Sáng và Tối; nền tròn phía sau pha từ chính màu này với màu thẻ.
 */
export const BLOB_COLORS = [
  "#F7A86A", // cam
  "#F48FB1", // hồng
  "#F6C945", // vàng
  "#5FCFA0", // xanh bạc hà
  "#62B2EE", // xanh trời
  "#A595F0", // tím oải hương
  "#F2806D", // san hô
  "#45C2BE", // xanh ngọc
  "#A2D265", // xanh nõn chuối
  "#D486DE", // tím phong lan
  "#7F9BF2", // xanh lam nhạt
] as const;

/** FNV-1a 32 bit: nhanh, ổn định giữa máy chủ và trình duyệt. */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Ngoại hình suy ra từ `seed` (thường là tên): cùng một người luôn cùng màu,
 * cùng nhịp. Nhịp và độ lệch khác nhau để cả danh sách không nhảy đồng loạt.
 */
export function blobLook(seed: string) {
  const h = hash(seed.trim().toLocaleLowerCase());
  return {
    color: BLOB_COLORS[h % BLOB_COLORS.length],
    cheeks: ((h >>> 24) & 3) === 0,
    hop: 4.2 + ((h >>> 4) % 9) * 0.25,
    blink: 3.4 + ((h >>> 10) % 7) * 0.3,
    look: 6 + ((h >>> 14) % 5) * 0.6,
    delay: -((h >>> 18) % 40) / 10,
    lookDir: (h >>> 22) & 1 ? 1 : -1,
  };
}

/* Ngũ giác bè, bo góc (30% mỗi cạnh) — dáng theo mẫu chủ dự án gửi. */
const BODY =
  "M25 17.3Q32 12.7 39 17.3L48.3 23.6Q55.3 28.2 52.6 35.8L49.1 45.9Q46.4 53.4 37.8 53.4L26.2 53.4Q17.6 53.4 14.9 45.9L11.4 35.8Q8.7 28.2 15.7 23.6Z";

/**
 * Ảnh đại diện mặc định: nhân vật hình khối có mắt, thở, chớp mắt, đảo mắt và
 * thỉnh thoảng nhún nhảy; rê chuột vào thì lắc lư. Tắt chuyển động khi hệ điều
 * hành bật "giảm chuyển động". Kích thước lấy từ `className` (mặc định size-9).
 * Chỉ để trang trí — tên người luôn được hiển thị cạnh bên.
 */
export function BlobAvatar({
  seed,
  className,
}: {
  seed: string;
  className?: string;
}) {
  const look = blobLook(seed || "?");
  const style = {
    "--qb-c": look.color,
    "--qb-hop": `${look.hop}s`,
    "--qb-blink": `${look.blink}s`,
    "--qb-look-dur": `${look.look}s`,
    "--qb-delay": `${look.delay}s`,
    "--qb-look": `${look.lookDir * 1.8}px`,
  } as CSSProperties;
  return (
    <span
      aria-hidden
      data-slot="blob-avatar"
      className={cn("qb size-9", className)}
      style={style}
    >
      <svg viewBox="0 0 64 64" focusable="false">
        <ellipse className="qb-shadow" cx="32" cy="56.2" rx="15" ry="2.4" />
        <g className="qb-body">
          <path className="qb-shape" d={BODY} />
          <ellipse
            className="qb-shine"
            cx="20.5"
            cy="25.5"
            rx="4.6"
            ry="2.4"
            transform="rotate(-34 20.5 25.5)"
          />
          {look.cheeks ? (
            <g className="qb-cheek">
              <ellipse cx="19.4" cy="41.6" rx="3.1" ry="1.8" />
              <ellipse cx="44.6" cy="41.6" rx="3.1" ry="1.8" />
            </g>
          ) : null}
          <g className="qb-look">
            <g className="qb-eyes">
              <ellipse className="qb-eye" cx="26" cy="34.5" rx="3.1" ry="4.5" />
              <ellipse className="qb-eye" cx="38" cy="34.5" rx="3.1" ry="4.5" />
              <circle className="qb-glint" cx="25" cy="32.4" r="1.15" />
              <circle className="qb-glint" cx="37" cy="32.4" r="1.15" />
            </g>
          </g>
        </g>
      </svg>
    </span>
  );
}
