import type { CSSProperties } from "react";
import { attr, kid, kids, path, toggle } from "./xml";

type Properties = Array<Element | null | undefined>;

export function wordValue(node: Element | null | undefined, name: string) {
  return attr(kid(node, name), "val");
}

export function property(sources: Properties, name: string, attribute = "val") {
  for (let index = sources.length - 1; index >= 0; index -= 1) {
    const value = attr(kid(sources[index], name), attribute);
    if (value !== null) return value;
  }
  return null;
}

export function wordToggle(sources: Properties, name: string) {
  for (let index = sources.length - 1; index >= 0; index -= 1) {
    const item = kid(sources[index], name);
    if (item) return toggle(item);
  }
  return false;
}

export function integer(value: string | null, min: number, max: number) {
  if (!value || !/^-?\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  if (Number.isSafeInteger(parsed) && parsed >= min && parsed <= max)
    return parsed;
  return undefined;
}

export function twips(value: string | null, min = 0, max = 31680) {
  const number = integer(value, min, max);
  return number === undefined ? undefined : number / 15;
}

function hex(value: string | null) {
  return value && /^[\da-f]{6}$/i.test(value) ? `#${value}` : undefined;
}

const themeAliases: Record<string, string> = {
  dark1: "dk1",
  light1: "lt1",
  dark2: "dk2",
  light2: "lt2",
  text1: "dk1",
  background1: "lt1",
  text2: "dk2",
  background2: "lt2",
  hyperlink: "hlink",
  followedHyperlink: "folHlink",
};

export function readWordTheme(root: Element | null) {
  const scheme = path(root, "themeElements", "clrScheme");
  const fonts = path(root, "themeElements", "fontScheme");
  function color(node: Element | null, attribute: "val" | "fill") {
    const prefix = attribute === "val" ? "theme" : "themeFill";
    const key = attr(node, attribute === "val" ? "themeColor" : "themeFill");
    const base = key && path(scheme, themeAliases[key] ?? key, "srgbClr");
    const system = key && path(scheme, themeAliases[key] ?? key, "sysClr");
    const raw =
      hex(attr(base || null, "val")) ?? hex(attr(system || null, "lastClr"));
    if (!raw) return hex(attr(node, attribute));
    const shade = attr(node, `${prefix}Shade`);
    const tint = attr(node, `${prefix}Tint`);
    const channel = (offset: number) => {
      const original = parseInt(raw.slice(offset, offset + 2), 16);
      const adjusted =
        shade && /^[\da-f]{2}$/i.test(shade)
          ? original * (parseInt(shade, 16) / 255)
          : tint && /^[\da-f]{2}$/i.test(tint)
            ? 255 - (255 - original) * (parseInt(tint, 16) / 255)
            : original;
      return Math.round(adjusted).toString(16).padStart(2, "0");
    };
    return `#${channel(1)}${channel(3)}${channel(5)}`;
  }
  function font(
    key: string,
    script: "Hans" | "Hant" | "Jpan" | "Hang" | undefined,
  ) {
    const match = /^(major|minor)(Ascii|HAnsi|EastAsia|Bidi)$/.exec(key);
    if (!match) return undefined;
    const group = kid(fonts, `${match[1]}Font`);
    if (match[2] === "EastAsia") {
      const specific =
        script &&
        kids(group, "font").find((item) => attr(item, "script") === script);
      return (
        attr(specific || null, "typeface") ||
        attr(kid(group, "ea"), "typeface") ||
        undefined
      );
    }
    return (
      attr(kid(group, match[2] === "Bidi" ? "cs" : "latin"), "typeface") ||
      undefined
    );
  }
  return { color, font };
}

type Theme = ReturnType<typeof readWordTheme>;

const FALLBACK_FONTS: Record<string, string> = {
  aptos: "Calibri, Arial, sans-serif",
  "aptos display": "Calibri, Arial, sans-serif",
  calibri: "Arial, sans-serif",
  cambria: '"Times New Roman", serif',
  dengxian: '"PingFang SC", "Noto Sans SC", sans-serif',
  simsun: '"Songti SC", "Noto Serif CJK SC", serif',
};

function fontFamily(font: string) {
  if (!/^[\p{L}\p{M}\p{N} ._-]{1,80}$/u.test(font)) return undefined;
  const fallback = FALLBACK_FONTS[font.toLowerCase()];
  return fallback ? `"${font}", ${fallback}` : `"${font}"`;
}

function runFont(sources: Properties, theme: Theme, text: string) {
  const lang = property(sources, "lang", "eastAsia") ?? "";
  const script = /^ja/i.test(lang)
    ? "Jpan"
    : /^ko/i.test(lang)
      ? "Hang"
      : /^zh-(TW|HK|MO|Hant)/i.test(lang)
        ? "Hant"
        : "Hans";
  const eastAsia =
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(
      text,
    );
  const attributes = eastAsia
    ? ["eastAsia", "ascii", "hAnsi"]
    : ["ascii", "hAnsi"];
  for (const name of attributes) {
    for (let index = sources.length - 1; index >= 0; index -= 1) {
      const node = kid(sources[index], "rFonts");
      const key = attr(node, `${name}Theme`);
      const font = (key && theme.font(key, script)) || attr(node, name);
      const family = font && fontFamily(font);
      if (family) return family;
    }
  }
  return undefined;
}

const HIGHLIGHTS = new Set([
  "black",
  "blue",
  "cyan",
  "green",
  "magenta",
  "red",
  "yellow",
  "white",
  "darkBlue",
  "darkCyan",
  "darkGreen",
  "darkMagenta",
  "darkRed",
  "darkYellow",
  "darkGray",
  "lightGray",
]);

function themedProperty(
  sources: Properties,
  name: string,
  theme: Theme,
  attribute: "val" | "fill",
) {
  for (let index = sources.length - 1; index >= 0; index -= 1) {
    const node = kid(sources[index], name);
    if (node) return theme.color(node, attribute);
  }
  return undefined;
}

export function runFormatting(sources: Properties, theme: Theme, text: string) {
  const size = integer(property(sources, "sz"), 2, 400);
  const highlight = property(sources, "highlight");
  const vertical = property(sources, "vertAlign");
  const underline = wordToggle(sources, "u");
  const strike =
    wordToggle(sources, "strike") || wordToggle(sources, "dstrike");
  const spacing = twips(property(sources, "spacing"), -31680);
  const caseStyle = wordToggle(sources, "caps") ? "uppercase" : undefined;
  const style: CSSProperties = {
    fontFamily: runFont(sources, theme, text),
    fontSize: size === undefined ? undefined : `${size / 2}pt`,
    color: themedProperty(sources, "color", theme, "val"),
    backgroundColor:
      highlight && HIGHLIGHTS.has(highlight)
        ? highlight === "darkYellow"
          ? "#808000"
          : highlight.toLowerCase()
        : themedProperty(sources, "shd", theme, "fill"),
    letterSpacing: spacing,
    textDecorationLine:
      [underline && "underline", strike && "line-through"]
        .filter(Boolean)
        .join(" ") || undefined,
    textTransform: caseStyle,
    fontVariantCaps: wordToggle(sources, "smallCaps")
      ? "small-caps"
      : undefined,
    verticalAlign:
      vertical === "superscript"
        ? "super"
        : vertical === "subscript"
          ? "sub"
          : undefined,
  };
  if (style.verticalAlign && size !== undefined)
    style.fontSize = `${size / 3}pt`;
  else if (style.verticalAlign) style.fontSize = "0.67em";
  return {
    style,
    bold: wordToggle(sources, "b"),
    italic: wordToggle(sources, "i"),
  };
}

export function paragraphFormatting(
  sources: Properties,
  theme: Theme,
  hasMarker: boolean,
) {
  const indent = (name: string) =>
    twips(property(sources, "ind", name), -31680);
  const spacing = (name: string) => property(sources, "spacing", name);
  const left = indent("start") ?? indent("left");
  const right = indent("end") ?? indent("right");
  const hanging = indent("hanging");
  const line = integer(spacing("line"), 1, 31680);
  const lineRule = spacing("lineRule") ?? "auto";
  const jc = property(sources, "jc");
  const align =
    jc === "both" || jc === "distribute"
      ? "justify"
      : jc === "center" ||
          jc === "right" ||
          jc === "left" ||
          jc === "start" ||
          jc === "end"
        ? jc
        : undefined;
  const direction = wordToggle(sources, "bidi") ? "rtl" : undefined;
  return {
    direction,
    indent: left,
    markerWidth: hanging,
    style: {
      marginInlineStart: left,
      marginInlineEnd: right,
      textIndent: hasMarker
        ? undefined
        : hanging === undefined
          ? indent("firstLine")
          : -hanging,
      marginTop: twips(spacing("before")),
      marginBottom: twips(spacing("after")),
      lineHeight:
        line === undefined
          ? undefined
          : lineRule === "auto"
            ? line / 240
            : `${line / 20}pt`,
      textAlign: align,
      backgroundColor: themedProperty(sources, "shd", theme, "fill"),
    } satisfies CSSProperties,
  } as const;
}

export function readWordStyles(root: Element | null) {
  const styles = new Map<string, Element>();
  const defaults = new Map<string, string>();
  for (const style of kids(root, "style")) {
    const id = attr(style, "styleId");
    const type = attr(style, "type");
    if (!id) continue;
    styles.set(id, style);
    if (type && ["1", "true", "on"].includes(attr(style, "default") ?? ""))
      defaults.set(type, id);
  }
  const cache = new Map<string, Element[]>();
  const chain = (type: string, id = defaults.get(type)) => {
    if (!id || !styles.has(id)) return [];
    const cached = cache.get(id);
    if (cached) return cached;
    const seen = new Set<string>();
    const nodes: Element[] = [];
    let current: string | null = id;
    while (current && !seen.has(current) && nodes.length < 32) {
      const node = styles.get(current);
      if (!node) break;
      seen.add(current);
      nodes.unshift(node);
      current = wordValue(node, "basedOn");
    }
    cache.set(id, nodes);
    return nodes;
  };
  return {
    chain,
    paragraph: path(root, "docDefaults", "pPrDefault", "pPr"),
    run: path(root, "docDefaults", "rPrDefault", "rPr"),
  };
}
