/**
 * Chuẩn hóa SVG xuất từ Figma (frontend/public/mascot/pinky/layers/*.svg)
 * thành module TS để render inline theo từng bộ phận.
 *
 *   pnpm mascot:import          # sinh lại pinky-parts.generated.ts
 *   pnpm mascot:import --check  # báo lỗi nếu file sinh ra lệch với SVG nguồn
 *
 * Không vẽ lại, không đổi tọa độ: chỉ kiểm tra viewBox 512, lọc phần tử/thuộc tính
 * ngoài allowlist, bỏ id không được tham chiếu và namespace id còn lại theo token
 * `__PK__` để mỗi instance thay bằng prefix riêng lúc render.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { PINKY_LAYERS } from "../src/features/mascot/assets/manifest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const layerDir = join(root, "public/mascot/pinky/layers");
const outFile = join(
  root,
  "src/features/mascot/assets/pinky-parts.generated.ts",
);
export const ID_TOKEN = "__PK__";

const ALLOWED_ELEMENTS = new Set([
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "defs",
  "linearGradient",
  "radialGradient",
  "stop",
  "clipPath",
  "mask",
]);
const ALLOWED_ATTRS = new Set([
  "id",
  "d",
  "fill",
  "fill-rule",
  "fill-opacity",
  "clip-rule",
  "clip-path",
  "mask",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "stroke-dasharray",
  "stroke-opacity",
  "opacity",
  "transform",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "width",
  "height",
  "points",
  "offset",
  "stop-color",
  "stop-opacity",
  "gradientUnits",
  "gradientTransform",
  "fx",
  "fy",
  "maskUnits",
  "clipPathUnits",
]);

export function normalizeLayerSvg(source: string, layerId: string) {
  const dom = new JSDOM(source, { contentType: "image/svg+xml" });
  const svg = dom.window.document.documentElement;
  if (svg.tagName !== "svg") throw new Error(`${layerId}: không phải SVG`);
  if (svg.getAttribute("viewBox") !== "0 0 512 512")
    throw new Error(
      `${layerId}: viewBox phải là "0 0 512 512", nhận "${svg.getAttribute("viewBox")}"`,
    );

  const walk = (el: Element) => {
    for (const child of [...el.children]) {
      if (!ALLOWED_ELEMENTS.has(child.tagName)) {
        throw new Error(
          `${layerId}: phần tử không được phép <${child.tagName}>`,
        );
      }
      for (const attr of [...child.attributes]) {
        if (!ALLOWED_ATTRS.has(attr.name))
          throw new Error(
            `${layerId}: thuộc tính không được phép ${attr.name}`,
          );
        if (/url\((?!#)/.test(attr.value) || /javascript:/i.test(attr.value))
          throw new Error(`${layerId}: tham chiếu ngoài trong ${attr.name}`);
      }
      walk(child);
    }
  };
  walk(svg);

  let markup = [...svg.children].map((c) => c.outerHTML).join("");
  const referenced = new Set(
    [...markup.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]!),
  );
  // Bỏ id chỉ mang tên layer Figma (khoảng trắng, "/"…), giữ id được tham chiếu.
  markup = markup.replace(/ id="([^"]*)"/g, (_, id: string) =>
    referenced.has(id) ? ` id="${ID_TOKEN}-${id}"` : "",
  );
  markup = markup.replace(/url\(#([^)]+)\)/g, `url(#${ID_TOKEN}-$1)`);
  markup = markup.replace(/\s*\n\s*/g, "").replace(/ xmlns="[^"]*"/g, "");
  // Giữ thuộc tính trình bày kế thừa từ thẻ <svg> gốc (Figma xuất fill="none").
  const inherited = ["fill", "stroke"]
    .filter((name) => svg.hasAttribute(name))
    .map((name) => ` ${name}="${svg.getAttribute(name)}"`)
    .join("");
  return inherited ? `<g${inherited}>${markup}</g>` : markup;
}

function build() {
  const parts: Record<
    string,
    { node: string; sha256: string; markup: string }
  > = {};
  for (const layer of PINKY_LAYERS) {
    const source = readFileSync(join(layerDir, `${layer.id}.svg`), "utf8");
    parts[layer.id] = {
      node: layer.node,
      sha256: createHash("sha256").update(source).digest("hex").slice(0, 16),
      markup: normalizeLayerSvg(source, layer.id),
    };
  }
  return `// File sinh tự động bởi frontend/scripts/import-pinky.ts — không sửa tay.
// Nguồn: SVG xuất từ Figma (file qKaqvKE8Dfehl38kfG6Y6Q, node theo manifest).
import type { PinkyLayerId } from "./manifest";

export const PINKY_ID_TOKEN = "${ID_TOKEN}";

export const PINKY_PARTS: Record<
  PinkyLayerId,
  { node: string; sha256: string; markup: string }
> = ${JSON.stringify(parts, null, 2)};
`;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const output = build();
  if (process.argv.includes("--check")) {
    const current = readFileSync(outFile, "utf8");
    if (current !== output) {
      console.error(
        "pinky-parts.generated.ts lệch với SVG nguồn. Chạy pnpm mascot:import.",
      );
      process.exit(1);
    }
    console.log("Pinky assets: đồng bộ.");
  } else {
    writeFileSync(outFile, output);
    console.log(`Đã ghi ${outFile}`);
  }
}
