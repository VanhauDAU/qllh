/**
 * Màu chủ đạo của workspace → bộ token shadcn cho cả Sáng và Tối.
 * Chỉ nhận mã hex 6 ký tự (đã kiểm tra ở schema), nên không thể chèn CSS tùy ý.
 * Chữ trên nền màu luôn được đẩy tới tương phản ≥ 4.5:1 (WCAG AA).
 */

export const DEFAULT_BRAND_COLOR = "#0e7c5e";

/** Bảng màu gợi ý: đã kiểm tra chữ trắng trên nền đạt AA ở chế độ Sáng. */
export const BRAND_PRESETS = [
  { id: "mint", color: "#0e7c5e" },
  { id: "teal", color: "#0f766e" },
  { id: "ocean", color: "#1d64b8" },
  { id: "indigo", color: "#4f46e5" },
  { id: "violet", color: "#7c3aed" },
  { id: "rose", color: "#be185d" },
  { id: "coral", color: "#c2410c" },
  { id: "slate", color: "#334155" },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
const LIGHT_SURFACE = "#ffffff";
const DARK_SURFACE = "#161e1b";
const INK = "#0b1a14";

type Rgb = [number, number, number];

function toRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toHex([r, g, b]: Rgb) {
  return `#${[r, g, b]
    .map((part) => Math.round(part).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Trộn `amount` phần màu `to` vào `from` (0 → from, 1 → to). */
function mix(from: string, to: string, amount: number) {
  const a = toRgb(from);
  const b = toRgb(to);
  return toHex([0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * amount) as Rgb);
}

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((part) => {
    const c = part / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

/** Trộn dần `color` về phía `toward` cho tới khi đạt tương phản với `background`. */
function ensureContrast(
  color: string,
  background: string,
  toward: string,
  min = 4.5,
) {
  for (let step = 0; step <= 20; step += 1) {
    const candidate = mix(color, toward, step / 20);
    if (contrast(candidate, background) >= min) return candidate;
  }
  return toward;
}

export function isBrandColor(value: unknown): value is string {
  return typeof value === "string" && HEX.test(value);
}

export type BrandTokens = Record<string, string>;

export function brandTokens(raw: string): {
  light: BrandTokens;
  dark: BrandTokens;
} {
  const base = raw.toLowerCase();
  // Màu quá sáng không dùng được làm nền nút ở chế độ Sáng: làm đậm tới mức đọc được.
  const primary = ensureContrast(base, LIGHT_SURFACE, INK, 3);
  const primaryForeground =
    contrast(primary, "#ffffff") >= 4.5 ? "#ffffff" : INK;
  const accent = mix(primary, LIGHT_SURFACE, 0.88);
  const accentForeground = ensureContrast(mix(primary, INK, 0.3), accent, INK);
  const light = {
    "--primary": primary,
    "--primary-foreground": primaryForeground,
    "--primary-hover": mix(
      primary,
      primaryForeground === INK ? LIGHT_SURFACE : "#000000",
      0.15,
    ),
    "--secondary": mix(primary, LIGHT_SURFACE, 0.9),
    "--secondary-foreground": accentForeground,
    "--accent": accent,
    "--accent-foreground": accentForeground,
    "--ring": mix(primary, LIGHT_SURFACE, 0.3),
    "--sidebar-primary": primary,
    "--sidebar-primary-foreground": primaryForeground,
    "--sidebar-accent": accent,
    "--sidebar-accent-foreground": accentForeground,
    "--sidebar-ring": mix(primary, LIGHT_SURFACE, 0.3),
    "--info-border": mix(primary, LIGHT_SURFACE, 0.7),
  };

  const darkPrimary = ensureContrast(
    mix(base, "#ffffff", 0.35),
    DARK_SURFACE,
    "#ffffff",
  );
  const darkPrimaryForeground = ensureContrast(
    mix(base, "#000000", 0.75),
    darkPrimary,
    "#000000",
  );
  const darkAccent = mix(base, DARK_SURFACE, 0.75);
  const darkAccentForeground = ensureContrast(
    mix(base, "#ffffff", 0.6),
    darkAccent,
    "#ffffff",
  );
  const dark = {
    "--primary": darkPrimary,
    "--primary-foreground": darkPrimaryForeground,
    "--primary-hover": mix(darkPrimary, "#ffffff", 0.15),
    "--secondary": mix(base, DARK_SURFACE, 0.82),
    "--secondary-foreground": darkAccentForeground,
    "--accent": darkAccent,
    "--accent-foreground": darkAccentForeground,
    "--ring": mix(darkPrimary, DARK_SURFACE, 0.2),
    "--sidebar-primary": darkPrimary,
    "--sidebar-primary-foreground": darkPrimaryForeground,
    "--sidebar-accent": darkAccent,
    "--sidebar-accent-foreground": darkAccentForeground,
    "--sidebar-ring": mix(darkPrimary, DARK_SURFACE, 0.2),
    "--info-border": mix(base, DARK_SURFACE, 0.6),
  };
  return { light, dark };
}

function declarations(tokens: BrandTokens) {
  return Object.entries(tokens)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
}

/**
 * CSS ghi đè token cho trang hiện tại. `html:root` có độ ưu tiên cao hơn
 * `:root` trong theme.css nên luôn thắng, kể cả với dialog/popover gắn vào body.
 * Màu mặc định trả về null để giữ bộ token Bạc hà đã tinh chỉnh tay.
 */
export function brandCss(color: string | null | undefined) {
  if (!isBrandColor(color) || color.toLowerCase() === DEFAULT_BRAND_COLOR)
    return null;
  return tokensCss(color, "html:root");
}

/** CSS xem trước (luôn sinh, ưu tiên cao hơn CSS đã lưu). */
export function brandPreviewCss(color: string) {
  return tokensCss(color, "html:root:root");
}

function tokensCss(color: string, selector: string) {
  const { light, dark } = brandTokens(color);
  return `${selector}{${declarations(light)}}${selector}.dark{${declarations(dark)}}`;
}
