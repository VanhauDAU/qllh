/**
 * Bỏ `<img>` không phải ảnh nhật ký khỏi HTML dán vào (không tải URL ngoài,
 * thiết kế 8.10) và trả danh sách `src` http(s) để giao diện nhắc tải lên.
 */
export function stripExternalImages(html: string) {
  const sources: string[] = [];
  if (typeof DOMParser === "undefined" || !/<img/i.test(html))
    return { html, sources };
  const parsed = new DOMParser().parseFromString(html, "text/html");
  for (const image of Array.from(parsed.querySelectorAll("img"))) {
    if (image.hasAttribute("data-image-id")) continue;
    const src = image.getAttribute("src") ?? "";
    if (/^https?:\/\//i.test(src) && !sources.includes(src)) sources.push(src);
    image.remove();
  }
  return { html: parsed.body.innerHTML, sources: sources.slice(0, 20) };
}
