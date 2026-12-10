import React from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, render, screen } from "@testing-library/react";
// @tiptap/core chỉ cài trong frontend/ui (pnpm không hoist lên gốc).
import { Editor } from "../../frontend/ui/node_modules/@tiptap/core/dist/index.js";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeJournalContent, type JournalDoc } from "@qllh/domain";
import { RichTextView } from "../../frontend/ui/src/components/rich-text/rich-text-view";
import {
  journalExtensions,
  type ImageResolverRef,
} from "../../frontend/ui/src/components/rich-text/extensions";
import { stripExternalImages } from "../../frontend/ui/src/components/rich-text/paste";

afterEach(cleanup);

const resolve = (imageId: string) =>
  imageId === "img00000001" ? `/files/${imageId}` : null;

const doc: JournalDoc = {
  type: "doc",
  content: [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Bài 3 · 你好" }],
    },
    {
      type: "paragraph",
      content: [
        { type: "text", text: "nǐ hǎo ", marks: [{ type: "bold" }] },
        {
          type: "text",
          text: "đỏ",
          marks: [
            { type: "textStyle", attrs: { color: "red", fontSize: "lg" } },
          ],
        },
        {
          type: "text",
          text: " vàng",
          marks: [{ type: "highlight", attrs: { color: "yellow" } }],
        },
        { type: "hardBreak" },
        {
          type: "text",
          text: "Tài liệu",
          marks: [{ type: "link", attrs: { href: "https://example.com/a" } }],
        },
      ],
    },
    {
      type: "orderedList",
      attrs: { start: 3 },
      content: [
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "一" }] },
          ],
        },
      ],
    },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableHeader",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Hán" }] },
              ],
            },
            {
              type: "tableCell",
              attrs: { colspan: 2, rowspan: 1 },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Nghĩa" }],
                },
              ],
            },
          ],
        },
      ],
    },
    { type: "image", attrs: { imageId: "img00000001", alt: "Bảng chữ" } },
    { type: "image", attrs: { imageId: "img00000002" } },
    {
      type: "blockquote",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Trích" }] },
      ],
    },
    { type: "horizontalRule" },
  ],
};

describe("RichTextView", () => {
  it("renders allowlisted nodes and marks", () => {
    const { container } = render(
      <RichTextView
        content={doc}
        resolveImageSrc={resolve}
        imageUnavailableLabel="Ảnh chưa hiển thị được"
      />,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "Bài 3 · 你好",
    );
    expect(container.querySelector("strong")?.textContent).toBe("nǐ hǎo ");
    const colored = container.querySelector('span[data-color="red"]');
    expect(colored?.className).toContain("text-red-700");
    expect(colored?.className).toContain("dark:text-red-400");
    expect(colored?.className).toContain("text-[1.25em]");
    expect(container.querySelector('mark[data-color="yellow"]')).not.toBeNull();
    const link = screen.getByRole("link", { name: "Tài liệu" });
    expect(link.getAttribute("href")).toBe("https://example.com/a");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(container.querySelector("ol")?.getAttribute("start")).toBe("3");
    expect(container.querySelector("th")?.textContent).toBe("Hán");
    expect(container.querySelector("td")?.getAttribute("colspan")).toBe("2");
    expect(
      screen.getByRole("img", { name: "Bảng chữ" }).getAttribute("src"),
    ).toBe("/files/img00000001");
    // Ảnh không có URL: khung thay thế, không thẻ img.
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText("Ảnh chưa hiển thị được")).toBeTruthy();
    expect(container.querySelector("blockquote")?.textContent).toBe("Trích");
    expect(container.querySelector("hr")).not.toBeNull();
    expect(container.querySelector("br")).not.toBeNull();
  });

  it("never renders executable links, unknown nodes or raw HTML", () => {
    const hostile = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { onclick: "alert(1)", style: "background:url(x)" },
          content: [
            {
              type: "text",
              text: "bấm",
              marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
            },
            {
              type: "text",
              text: " dữ liệu",
              marks: [
                {
                  type: "link",
                  attrs: { href: "data:text/html,<script>1</script>" },
                },
              ],
            },
            {
              type: "text",
              text: " http",
              marks: [{ type: "link", attrs: { href: "http://example.com" } }],
            },
            {
              type: "text",
              text: " màu lạ",
              marks: [{ type: "textStyle", attrs: { color: "#ff0000" } }],
            },
          ],
        },
        { type: "script", content: [{ type: "text", text: "alert(2)" }] },
        { type: "iframe", attrs: { src: "https://evil.example" } },
        { type: "image", attrs: { src: "https://evil.example/x.png" } },
        {
          type: "paragraph",
          content: [{ type: "text", text: "<img src=x onerror=alert(3)>" }],
        },
      ],
    };
    const { container } = render(
      <RichTextView content={hostile} resolveImageSrc={() => "/never"} />,
    );
    expect(container.querySelectorAll("a")).toHaveLength(0);
    expect(container.querySelector("script, iframe, img, style")).toBeNull();
    expect(container.querySelector("[onclick], [onerror], [style]")).toBeNull();
    expect(container.querySelector("[data-color]")).toBeNull();
    // Chữ của node lạ vẫn được giữ, chỉ dưới dạng văn bản.
    expect(container.textContent).toContain("alert(2)");
    expect(container.textContent).toContain("<img src=x onerror=alert(3)>");
  });

  it("works without a client runtime (server component)", () => {
    const html = renderToStaticMarkup(
      <RichTextView content={doc} resolveImageSrc={resolve} />,
    );
    expect(html).toContain("<h2>");
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("falls back to an empty paragraph for invalid content", () => {
    const { container } = render(
      <RichTextView content={"<b>x</b>"} resolveImageSrc={resolve} />,
    );
    expect(container.querySelector("b")).toBeNull();
    expect(container.textContent).toBe("");
  });
});

describe("Tiptap extensions", () => {
  const resolver: ImageResolverRef = {
    current: { resolveImageSrc: resolve, unavailableLabel: "" },
    listeners: new Set(),
  };

  it("round-trips token attributes exactly as the domain schema", () => {
    const editor = new Editor({
      extensions: journalExtensions({ resolver }),
      content: doc,
    });
    const { content, removed } = normalizeJournalContent(editor.getJSON());
    editor.destroy();
    expect(removed).toEqual([]);
    expect(content).toEqual(doc);
  });

  it("drops pasted inline styles and external images", () => {
    const editor = new Editor({
      extensions: journalExtensions({ resolver }),
      content:
        '<p><span style="color:#f00">đỏ</span> <mark style="background:#0f0">nền</mark> <a href="javascript:alert(1)">x</a></p><img src="https://evil.example/a.png"><img data-image-id="img00000001" src="https://evil.example/b.png">',
    });
    const { content } = normalizeJournalContent(editor.getJSON());
    editor.destroy();
    expect(content).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "đỏ " },
            {
              type: "text",
              text: "nền",
              marks: [{ type: "highlight", attrs: { color: "yellow" } }],
            },
            { type: "text", text: " x" },
          ],
        },
        { type: "image", attrs: { imageId: "img00000001" } },
      ],
    });
  });

  it("reports external pasted images without fetching them", () => {
    const { html, sources } = stripExternalImages(
      '<p>a</p><img src="https://cdn.example/a.png"><img src="data:image/png;base64,AA"><img data-image-id="img00000001">',
    );
    expect(sources).toEqual(["https://cdn.example/a.png"]);
    expect(html).not.toContain("cdn.example");
    expect(html).not.toContain("data:image");
    expect(html).toContain('data-image-id="img00000001"');
  });
});

describe("no raw HTML rendering in M04 UI", () => {
  const root = process.cwd();
  const dirs = [
    "frontend/src/features/m04",
    "frontend/ui/src/components/rich-text",
  ];

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory()
        ? files(path)
        : /\.(ts|tsx)$/.test(name)
          ? [path]
          : [];
    });
  }

  it("never uses dangerouslySetInnerHTML", () => {
    const sources = dirs.flatMap((dir) => files(join(root, dir)));
    expect(sources.length).toBeGreaterThan(5);
    const offenders = sources.filter((path) =>
      readFileSync(path, "utf8").includes("dangerouslySetInnerHTML"),
    );
    expect(offenders).toEqual([]);
  });
});
