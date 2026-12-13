import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import { PortalNav } from "../../frontend/src/features/portals/layout/portal-nav";
import {
  findActiveTrail,
  portalNavigation,
} from "../../frontend/src/features/portals/navigation";
import { toPortalPath } from "../../frontend/src/features/portals/paths";
import { SidebarProvider } from "../../frontend/ui/src/components/sidebar";
import { TooltipProvider } from "../../frontend/ui/src/components/tooltip";

const route = { pathname: "/giaovien" };
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return {
    default: (props: React.ComponentProps<"a">) => createElement("a", props),
  };
});

const CLASSES = "Lớp & học viên";
const MATERIALS = "Học liệu & bài tập";

const menu = (
  sidebarOpen = true,
  portal: "teacher" | "student" = "teacher",
) => (
  <NextIntlClientProvider
    locale="vi"
    messages={messages.vi}
    timeZone="Asia/Ho_Chi_Minh"
  >
    <TooltipProvider>
      <SidebarProvider defaultOpen={sidebarOpen}>
        <PortalNav
          navigation={portalNavigation[portal]}
          pathname={toPortalPath(portal, route.pathname)}
        />
      </SidebarProvider>
    </TooltipProvider>
  </NextIntlClientProvider>
);
const group = (name: string) => screen.getByRole("button", { name });
const expanded = (name: string) => group(name).getAttribute("aria-expanded");

beforeEach(() => {
  route.pathname = "/giaovien";
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("menu giáo viên", () => {
  it("ở Tổng quan mọi nhóm đóng, mục chưa có chức năng bị ẩn", () => {
    render(menu());
    expect(expanded(CLASSES)).toBe("false");
    expect(expanded(MATERIALS)).toBe("false");
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["Tổng quan", "Lịch dạy", "Tuyển sinh"],
    );
    expect(screen.queryByText("Học phí")).toBeNull();
  });

  it("mở nhóm này thì nhóm kia đóng, bấm lại thì thu vào", async () => {
    render(menu());
    fireEvent.click(group(CLASSES));
    expect(expanded(CLASSES)).toBe("true");
    expect(screen.getByRole("link", { name: "Điểm danh" })).toBeTruthy();

    fireEvent.click(group(MATERIALS));
    expect(expanded(CLASSES)).toBe("false");
    expect(expanded(MATERIALS)).toBe("true");
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Điểm danh" })).toBeNull(),
    );

    fireEvent.click(group(MATERIALS));
    expect(expanded(MATERIALS)).toBe("false");
  });

  it("nhóm của trang đang mở tự mở, kể cả ở trang con và khi đổi trang", () => {
    route.pathname = "/lop-hoc/abc";
    const view = render(menu());
    expect(expanded(CLASSES)).toBe("true");
    expect(
      screen
        .getByRole("link", { name: "Lớp học" })
        .getAttribute("aria-current"),
    ).toBe("page");

    route.pathname = "/giaovien/bai-tap";
    view.rerender(menu());
    expect(expanded(CLASSES)).toBe("false");
    expect(expanded(MATERIALS)).toBe("true");

    route.pathname = "/giaovien/lich-day";
    view.rerender(menu());
    expect(expanded(MATERIALS)).toBe("true");
  });

  it("sidebar chỉ còn icon: nhóm mở thành menu bay ra", async () => {
    render(menu(false));
    fireEvent.click(group(CLASSES));
    expect(
      await screen.findByRole("menuitem", { name: "Học viên" }),
    ).toBeTruthy();
  });

  it("breadcrumb theo nhóm mới, bỏ tên nhóm khi mục hiện thẳng", () => {
    const trail = (path: string) =>
      findActiveTrail(portalNavigation.teacher, path);
    expect(trail("/giaovien/nhan-xet").section?.id).toBe("classes");
    expect(trail("/giaovien/tuyen-sinh").section).toBeUndefined();
    expect(trail("/giaovien/tuyen-sinh").item?.label).toBe("navAdmissions");
  });
});

it("menu học viên giữ nguyên: mọi mục luôn hiện, có mục Sắp có", () => {
  route.pathname = "/";
  render(menu(true, "student"));
  expect(screen.getByRole("link", { name: "Bài tập" })).toBeTruthy();
  expect(screen.getByText("Học phí")).toBeTruthy();
});
