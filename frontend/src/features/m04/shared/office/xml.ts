import {
  OfficeParseError,
  relsPath,
  resolvePart,
  type ZipArchive,
} from "./zip";

/** XML Office đọc theo `localName` để không phụ thuộc tiền tố namespace. */
export function parseXml(text: string) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length)
    throw new OfficeParseError("XML_INVALID");
  return doc;
}

export function kids(element: Element | null | undefined, name?: string) {
  if (!element) return [];
  const out: Element[] = [];
  for (const node of Array.from(element.children))
    if (!name || node.localName === name) out.push(node);
  return out;
}

export function kid(element: Element | null | undefined, name: string) {
  if (!element) return null;
  for (const node of Array.from(element.children))
    if (node.localName === name) return node;
  return null;
}

/** Theo một chuỗi tên con trực tiếp: `path(el, "spPr", "xfrm", "off")`. */
export function path(element: Element | null | undefined, ...names: string[]) {
  let current: Element | null | undefined = element;
  for (const name of names) current = kid(current, name);
  return current ?? null;
}

export function all(root: Element | Document | null | undefined, name: string) {
  if (!root) return [];
  return Array.from(root.getElementsByTagNameNS("*", name));
}

export function attr(element: Element | null | undefined, name: string) {
  if (!element) return null;
  for (const item of Array.from(element.attributes))
    if (item.localName === name) return item.value;
  return null;
}

/** Thuộc tính quan hệ `r:id`/`r:embed` (phân biệt với `id` thường cùng tên). */
export function relAttr(element: Element | null | undefined, name = "id") {
  if (!element) return null;
  for (const item of Array.from(element.attributes))
    if (
      item.localName === name &&
      (item.namespaceURI?.endsWith("/relationships") || item.prefix === "r")
    )
      return item.value;
  return null;
}

export function numberAttr(element: Element | null | undefined, name: string) {
  const value = attr(element, name);
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** `w:b`, `w:i`…: có mặt là bật, trừ khi `val` là false/0/none. */
export function toggle(element: Element | null | undefined) {
  if (!element) return false;
  const value = attr(element, "val");
  return value === null || !["0", "false", "none", "off"].includes(value);
}

export type Relationship = { target: string; type: string; external: boolean };

export async function readRels(zip: ZipArchive, part: string) {
  const map = new Map<string, Relationship>();
  const text = await zip.text(relsPath(part));
  if (!text) return map;
  for (const rel of all(parseXml(text), "Relationship")) {
    const id = attr(rel, "Id");
    const target = attr(rel, "Target");
    if (!id || !target) continue;
    const external = attr(rel, "TargetMode") === "External";
    map.set(id, {
      target: external ? target : resolvePart(part, target),
      type: attr(rel, "Type") ?? "",
      external,
    });
  }
  return map;
}

const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
};

/**
 * Ảnh trong gói thành `blob:` URL (chỉ ảnh raster; EMF/WMF/SVG bỏ qua).
 * Gom URL vào `urls` để giải phóng khi đóng xem trước.
 */
export function imageLoader(zip: ZipArchive, urls: string[]) {
  const cache = new Map<string, Promise<string | null>>();
  return (part: string) => {
    const cached = cache.get(part);
    if (cached) return cached;
    const extension = part.split(".").pop()?.toLowerCase() ?? "";
    const mime = IMAGE_MIME[extension];
    const promise = mime
      ? zip.bytes(part).then((data) => {
          if (!data) return null;
          const url = URL.createObjectURL(
            new Blob([data as BlobPart], { type: mime }),
          );
          urls.push(url);
          return url;
        })
      : Promise.resolve(null);
    cache.set(part, promise);
    return promise;
  };
}

/** Chỉ giữ liên kết http(s)/mailto; còn lại bỏ (không tạo `javascript:`…). */
export function safeHref(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return ["http:", "https:", "mailto:"].includes(url.protocol)
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
