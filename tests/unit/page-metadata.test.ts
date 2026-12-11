import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Mọi trang phải có tiêu đề tab riêng: `page.tsx` (và `not-found.tsx`) dưới
 * `frontend/src/app` phải export `metadata` hoặc `generateMetadata`.
 * Chỉ trang chuyển hướng ngay (không hiển thị gì) được miễn, kèm lý do.
 */
const appDir = join(process.cwd(), "frontend/src/app");

const exempt: Record<string, string> = {
  "page.tsx": "chỉ chuyển hướng về cổng theo vai trò hoặc /login",
  "account/page.tsx": "chỉ chuyển hướng về cổng theo vai trò",
  "activate/page.tsx": "URL cũ, chuyển hướng về /giaovien/activate",
  "activate-admin/page.tsx": "URL cũ, chuyển hướng về /admin/activate",
  "two-factor/page.tsx": "URL cũ, chuyển hướng về /admin/two-factor",
  "two-factor/setup/page.tsx":
    "URL cũ, chuyển hướng về /admin/two-factor/setup",
  "(portals)/hocvien/don-dang-ky/page.tsx":
    "đã gộp vào Lớp của tôi, chỉ chuyển hướng",
  "(portals)/hocvien/loi-moi/page.tsx":
    "đã gộp vào Lớp của tôi, chỉ chuyển hướng",
  "(portals)/giaovien/loi-moi/page.tsx":
    "đã gộp vào trang Tuyển sinh, chỉ chuyển hướng",
  "(portals)/giaovien/(shell)/diem-danh/[lessonId]/page.tsx":
    "điểm danh từng buổi đã gộp vào tab Điểm danh của lớp (ADR 0013), chỉ chuyển hướng",
};

const metadataExport =
  /export\s+(?:const\s+(?:metadata|generateMetadata)\b|(?:async\s+)?function\s+generateMetadata\b)/;

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "api" ? [] : routeFiles(path);
    return /^(page|not-found)\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const files = routeFiles(appDir).map((path) => ({
  route: relative(appDir, path).split("\\").join("/"),
  source: readFileSync(path, "utf8"),
}));

describe("page titles", () => {
  it("finds the app's pages", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.filter(({ route }) => !(route in exempt)))(
    "$route exports metadata or generateMetadata",
    ({ source }) => {
      expect(source).toMatch(metadataExport);
    },
  );

  it.each(Object.entries(exempt))(
    "exemption %s is still a redirect-only page (%s)",
    (route) => {
      const file = files.find((item) => item.route === route);
      expect(file, `${route} không còn tồn tại`).toBeDefined();
      expect(file!.source).toMatch(/\bredirect\(/);
      expect(file!.source, "trang có JSX thì phải có tiêu đề").not.toMatch(
        /return\s*\(|<[A-Za-z]/,
      );
      expect(file!.source).not.toMatch(metadataExport);
    },
  );

  it("root layout sets the title template", () => {
    const layout = readFileSync(join(appDir, "layout.tsx"), "utf8");
    expect(layout).toMatch(/template:\s*TITLE_TEMPLATE/);
  });
});
