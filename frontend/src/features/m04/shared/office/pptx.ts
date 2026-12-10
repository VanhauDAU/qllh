import {
  all,
  attr,
  imageLoader,
  kid,
  kids,
  numberAttr,
  parseXml,
  path,
  readRels,
  relAttr,
  type Relationship,
} from "./xml";
import { OfficeParseError, readZip, type ZipArchive } from "./zip";

/** Khung theo phần trăm kích thước trang chiếu. */
export type Box = { x: number; y: number; w: number; h: number };

export type SlideRun = {
  text: string;
  /** Cỡ chữ theo % chiều rộng trang chiếu (dùng đơn vị `cqw`). */
  size: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
};

export type SlideParagraph = {
  align: "left" | "center" | "right" | "justify";
  level: number;
  bullet?: string;
  runs: SlideRun[];
};

export type SlideItem =
  | {
      kind: "text";
      box: Box;
      fill?: string;
      anchor: "top" | "middle" | "bottom";
      paragraphs: SlideParagraph[];
    }
  | { kind: "image"; box: Box; src: string }
  | { kind: "table"; box: Box; rows: string[][] };

export type Slide = { background?: string; items: SlideItem[] };
export type Presentation = {
  ratio: number;
  slides: Slide[];
  truncated: boolean;
};

const MAX_SLIDES = 300;

type Transform = { ox: number; oy: number; sx: number; sy: number };
const IDENTITY: Transform = { ox: 0, oy: 0, sx: 1, sy: 1 };

function hex(element: Element | null | undefined) {
  const value = attr(path(element, "solidFill", "srgbClr"), "val");
  return value && /^[0-9a-f]{6}$/i.test(value) ? `#${value}` : undefined;
}

function frame(xfrm: Element | null) {
  const off = kid(xfrm, "off");
  const ext = kid(xfrm, "ext");
  if (!off || !ext) return null;
  return {
    x: numberAttr(off, "x") ?? 0,
    y: numberAttr(off, "y") ?? 0,
    w: numberAttr(ext, "cx") ?? 0,
    h: numberAttr(ext, "cy") ?? 0,
  };
}

/** Khung placeholder kế thừa từ bố cục rồi tới slide master. */
type Placeholders = Array<{
  type: string;
  idx: string;
  frame: NonNullable<ReturnType<typeof frame>>;
}>;

async function placeholders(zip: ZipArchive, part: string | undefined) {
  const out: Placeholders = [];
  if (!part) return out;
  const text = await zip.text(part);
  if (!text) return out;
  for (const sp of all(parseXml(text), "sp")) {
    const ph = path(sp, "nvSpPr", "nvPr", "ph");
    const box = frame(path(sp, "spPr", "xfrm"));
    if (ph && box)
      out.push({
        type: attr(ph, "type") ?? "body",
        idx: attr(ph, "idx") ?? "",
        frame: box,
      });
  }
  return out;
}

function findPlaceholder(lists: Placeholders[], type: string, idx: string) {
  for (const list of lists) {
    const byIdx = idx ? list.find((item) => item.idx === idx) : undefined;
    const byType = list.find((item) => item.type === type);
    if (byIdx ?? byType) return (byIdx ?? byType)!.frame;
  }
  return null;
}

/**
 * Đọc PPTX thành từng trang chiếu đơn giản hóa: hộp chữ (căn lề, cỡ chữ,
 * đậm/nghiêng, màu, dấu đầu dòng), ảnh, bảng (chỉ chữ), màu nền đơn. Vị trí
 * theo tỷ lệ trang; không hiệu ứng, không SmartArt/biểu đồ, không video.
 */
export async function parsePptx(
  buffer: ArrayBuffer,
  urls: string[],
): Promise<Presentation> {
  const zip = readZip(buffer);
  const main = "ppt/presentation.xml";
  const text = await zip.text(main);
  if (!text) throw new OfficeParseError("PPTX_NO_PRESENTATION");
  const presentation = parseXml(text);
  const size = all(presentation, "sldSz")[0];
  const slideW = numberAttr(size, "cx") ?? 12_192_000;
  const slideH = numberAttr(size, "cy") ?? 6_858_000;
  const slideWidthPt = slideW / 12_700;
  const rels = await readRels(zip, main);
  const loadImage = imageLoader(zip, urls);
  const layoutCache = new Map<string, Promise<Placeholders[]>>();

  const ids = all(presentation, "sldId");
  const slides: Slide[] = [];
  for (const sldId of ids.slice(0, MAX_SLIDES)) {
    const rel = rels.get(relAttr(sldId) ?? "");
    if (!rel || rel.external) continue;
    const slideText = await zip.text(rel.target);
    if (!slideText) continue;
    const slideDoc = parseXml(slideText);
    const slideRels = await readRels(zip, rel.target);
    const layout = [...slideRels.values()].find((item) =>
      item.type.endsWith("/slideLayout"),
    )?.target;
    if (layout && !layoutCache.has(layout))
      layoutCache.set(
        layout,
        (async () => {
          const layoutRels = await readRels(zip, layout);
          const master = [...layoutRels.values()].find((item) =>
            item.type.endsWith("/slideMaster"),
          )?.target;
          return [
            await placeholders(zip, layout),
            await placeholders(zip, master),
          ];
        })(),
      );
    const inherited = layout ? await layoutCache.get(layout)! : [];

    const items: SlideItem[] = [];
    const toBox = (
      raw: { x: number; y: number; w: number; h: number },
      t: Transform,
    ): Box => ({
      x: ((t.ox + raw.x * t.sx) / slideW) * 100,
      y: ((t.oy + raw.y * t.sy) / slideH) * 100,
      w: ((raw.w * t.sx) / slideW) * 100,
      h: ((raw.h * t.sy) / slideH) * 100,
    });

    const walk = async (
      tree: Element | null,
      t: Transform,
      links: Map<string, Relationship>,
    ) => {
      for (const node of kids(tree)) {
        if (node.localName === "grpSp") {
          const xfrm = path(node, "grpSpPr", "xfrm");
          const outer = frame(xfrm);
          const chOff = kid(xfrm, "chOff");
          const chExt = kid(xfrm, "chExt");
          if (!outer || !chOff || !chExt) {
            await walk(node, t, links);
            continue;
          }
          const cw = numberAttr(chExt, "cx") || 1;
          const ch = numberAttr(chExt, "cy") || 1;
          const sx = outer.w / cw;
          const sy = outer.h / ch;
          await walk(
            node,
            {
              ox: t.ox + (outer.x - (numberAttr(chOff, "x") ?? 0) * sx) * t.sx,
              oy: t.oy + (outer.y - (numberAttr(chOff, "y") ?? 0) * sy) * t.sy,
              sx: t.sx * sx,
              sy: t.sy * sy,
            },
            links,
          );
        } else if (node.localName === "sp") {
          const ph = path(node, "nvSpPr", "nvPr", "ph");
          const type = attr(ph, "type") ?? (ph ? "body" : "");
          const raw =
            frame(path(node, "spPr", "xfrm")) ??
            (ph
              ? findPlaceholder(inherited, type, attr(ph, "idx") ?? "")
              : null);
          if (!raw) continue;
          const body = kid(node, "txBody");
          const isTitle = type === "title" || type === "ctrTitle";
          const scale =
            (numberAttr(path(body, "bodyPr", "normAutofit"), "fontScale") ??
              100_000) / 100_000;
          const paragraphs: SlideParagraph[] = [];
          for (const p of kids(body, "p")) {
            const props = kid(p, "pPr");
            const algn = attr(props, "algn");
            const defaults = kid(props, "defRPr");
            const runs: SlideRun[] = [];
            for (const r of kids(p)) {
              if (
                r.localName !== "r" &&
                r.localName !== "fld" &&
                r.localName !== "br"
              )
                continue;
              const rPr = kid(r, "rPr");
              const sz =
                (numberAttr(rPr, "sz") ??
                  numberAttr(defaults, "sz") ??
                  (isTitle ? 3600 : ph ? 2000 : 1800)) / 100;
              runs.push({
                text:
                  r.localName === "br"
                    ? "\n"
                    : (kid(r, "t")?.textContent ?? ""),
                size: ((sz * scale) / slideWidthPt) * 100,
                bold: attr(rPr, "b") === "1",
                italic: attr(rPr, "i") === "1",
                underline: Boolean(attr(rPr, "u")) && attr(rPr, "u") !== "none",
                color: hex(rPr),
              });
            }
            const char = attr(kid(props, "buChar"), "char");
            const auto = kid(props, "buAutoNum");
            const level = numberAttr(props, "lvl") ?? 0;
            paragraphs.push({
              align:
                algn === "ctr"
                  ? "center"
                  : algn === "r"
                    ? "right"
                    : algn === "just"
                      ? "justify"
                      : "left",
              level,
              bullet:
                kid(props, "buNone") || !runs.some((run) => run.text.trim())
                  ? undefined
                  : char
                    ? "•"
                    : auto
                      ? `${paragraphs.filter((item) => item.bullet && item.level === level).length + 1}.`
                      : type === "body" && ph
                        ? "•"
                        : undefined,
              runs,
            });
          }
          const fill = hex(kid(node, "spPr"));
          if (
            !paragraphs.some((item) =>
              item.runs.some((run) => run.text.trim()),
            ) &&
            !fill
          )
            continue;
          const anchor = attr(kid(body, "bodyPr"), "anchor");
          items.push({
            kind: "text",
            box: toBox(raw, t),
            fill,
            anchor:
              anchor === "ctr"
                ? "middle"
                : anchor === "b"
                  ? "bottom"
                  : isTitle
                    ? "middle"
                    : "top",
            paragraphs,
          });
        } else if (node.localName === "pic") {
          const raw = frame(path(node, "spPr", "xfrm"));
          const target = links.get(
            relAttr(all(node, "blip")[0], "embed") ?? "",
          );
          if (!raw || !target || target.external) continue;
          const src = await loadImage(target.target);
          if (src) items.push({ kind: "image", box: toBox(raw, t), src });
        } else if (node.localName === "graphicFrame") {
          const raw = frame(kid(node, "xfrm"));
          const tbl = all(node, "tbl")[0];
          if (!raw || !tbl) continue;
          const rows = kids(tbl, "tr").map((tr) =>
            kids(tr, "tc").map((tc) =>
              all(tc, "t")
                .map((item) => item.textContent ?? "")
                .join(" "),
            ),
          );
          items.push({ kind: "table", box: toBox(raw, t), rows });
        }
      }
    };

    await walk(all(slideDoc, "spTree")[0] ?? null, IDENTITY, slideRels);
    slides.push({
      background: hex(path(all(slideDoc, "bg")[0], "bgPr")),
      items,
    });
  }
  return {
    ratio: slideW / slideH,
    slides,
    truncated: ids.length > MAX_SLIDES,
  };
}
