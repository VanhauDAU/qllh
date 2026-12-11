import React, { useSyncExternalStore } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";

// URL giả lập: `useSearchParams` đọc lại sau mỗi lần `history.replaceState`.
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(subscribe, () => window.location.search),
    ),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/hocvien/lop-hoc/x",
}));

const lesson = (
  id: string,
  code: string,
  title: string | null,
  day: number,
) => ({ id, code, title, startsAt: `2026-12-${day}T12:00:00.000Z` });
const base = {
  membershipId: "m1",
  classId: "c1",
  className: "HSK1 - online",
  code: "TL",
  description: null,
  bytes: null,
  allowDownload: false,
  canPreview: true,
  externalUrl: null,
  externalProvider: null,
  expiresAt: null,
};
const data = {
  classes: [
    {
      membershipId: "m1",
      classId: "c1",
      className: "HSK1 - online",
      mode: "LIVE",
    },
  ],
  completed: false,
  items: [
    {
      ...base,
      shareId: "s1",
      title: "youtu.be/MYfINgAA4Ss",
      kind: "LINK",
      group: "LINK",
      externalUrl: "https://youtu.be/MYfINgAA4Ss",
      externalProvider: "YOUTUBE",
      sharedAt: "2026-12-10T08:00:00.000Z",
      lessons: [lesson("l2", "B002", null, 12)],
    },
    {
      ...base,
      shareId: "s2",
      title: "audio Xin chào",
      kind: "FILE",
      group: "AUDIO",
      bytes: 37_457,
      allowDownload: true,
      sharedAt: "2026-12-01T08:00:00.000Z",
      lessons: [lesson("l1", "B001", "Ôn tập HSK1", 10)],
    },
    {
      ...base,
      shareId: "s3",
      title: "Bai_01_Chao_hoi",
      kind: "FILE",
      group: "POWERPOINT",
      bytes: 3_479_809,
      sharedAt: "2026-12-05T08:00:00.000Z",
      lessons: [],
    },
  ],
};

vi.mock("@/lib/api-query", () => ({
  useApiQuery: () => ({
    data,
    error: null,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));

const { MemberDocumentsList } =
  await import("../../frontend/src/features/m04/library/member-documents");

function show(search = "?tab=tai-lieu") {
  window.history.replaceState(null, "", `/hocvien/lop-hoc/x${search}`);
  render(
    <NextIntlClientProvider
      locale="vi"
      messages={messages.vi}
      timeZone="Asia/Ho_Chi_Minh"
    >
      <MemberDocumentsList membershipId="m1" showClassFilter={false} />
    </NextIntlClientProvider>,
  );
}
const menu = () => screen.getByRole("navigation", { name: "Chọn buổi học" });
const rows = () =>
  screen
    .getAllByRole("listitem")
    .filter((node) => !menu().contains(node))
    .map((node) => node.textContent ?? "");

describe("Tab Tài liệu của học viên", () => {
  beforeEach(() => {
    // Giữa buổi B001 (10/12, đã học) và B002 (12/12, sắp tới).
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T00:00:00.000Z"));
    const replace = window.history.replaceState.bind(window.history);
    vi.spyOn(window.history, "replaceState").mockImplementation((...args) => {
      replace(...args);
      for (const listener of listeners) listener();
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("menu có Tất cả, Dùng chung và từng buổi kèm nhãn Sắp tới/Vừa học", () => {
    show();
    const items = within(menu())
      .getAllByRole("button")
      .map((node) => node.getAttribute("aria-label") ?? "");
    expect(items[0]).toBe("Tất cả tài liệu, 3 tài liệu");
    expect(items[1]).toBe("Tài liệu dùng chung, 1 tài liệu");
    expect(items[2]).toContain("Buổi B002");
    expect(items[2]).toContain("Sắp tới");
    expect(items[3]).toContain("Ôn tập HSK1");
    expect(items[3]).toContain("Vừa học");
  });

  it("mục Tất cả gợi ý buổi tới, buổi vừa học và xếp mới nhất trước", () => {
    show();
    expect(
      screen.getByRole("button", { name: /Chuẩn bị cho buổi tới.*Buổi B002/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Ôn lại buổi vừa học.*Ôn tập HSK1/ }),
    ).toBeTruthy();
    const list = rows();
    expect(list[0]).toContain("youtu.be");
    expect(list[0]).toContain("Mới");
    expect(list[0]).toContain("Video YouTube");
    expect(list[0]).toContain("Buổi B002");
    expect(list[1]).toContain("Bai_01_Chao_hoi");
    expect(list[1]).toContain("Tài liệu dùng chung");
    expect(list[2]).toContain("Âm thanh · 37,46 KB · Ôn tập HSK1");
    expect(list[2]).not.toContain("Mới");
  });

  it("chọn buổi trong menu chỉ hiện tài liệu của buổi đó và ghi vào URL", () => {
    show();
    act(() => {
      fireEvent.click(
        within(menu()).getByRole("button", { name: /Ôn tập HSK1/ }),
      );
    });
    expect(window.location.search).toBe("?tab=tai-lieu&lessonId=l1");
    expect(
      screen.getByRole("heading", { level: 2, name: /Ôn tập HSK1/ }),
    ).toBeTruthy();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("audio Xin chào");
  });

  it("chip loại tài liệu lọc ngay danh sách", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "PowerPoint (1)" }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain("Bai_01_Chao_hoi");
  });

  it("link từ tab Lịch học tới buổi chưa có tài liệu báo rõ ràng", () => {
    show("?tab=tai-lieu&lessonId=khong-co");
    expect(screen.getByText("Buổi này chưa có tài liệu")).toBeTruthy();
  });

  it("chỉ có nút tải xuống khi giáo viên cho phép", () => {
    show();
    expect(
      screen.getByRole("link", { name: "Tải xuống audio Xin chào" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Tải xuống Bai_01_Chao_hoi" }),
    ).toBeNull();
  });

  it("dạng Thẻ: nhớ lựa chọn, có ảnh bìa YouTube và nút tải", () => {
    window.localStorage.removeItem("qllh-student-docs-layout");
    show();
    fireEvent.click(screen.getByRole("button", { name: "Thẻ" }));
    expect(window.localStorage.getItem("qllh-student-docs-layout")).toBe(
      "grid",
    );
    const covers = [...document.querySelectorAll("li img")].map((img) =>
      img.getAttribute("src"),
    );
    expect(covers).toContain(
      "https://i.ytimg.com/vi/MYfINgAA4Ss/hqdefault.jpg",
    );
    expect(
      screen.getByRole("link", { name: "Tải xuống audio Xin chào" }),
    ).toBeTruthy();
    cleanup();
    show();
    expect(
      screen.getByRole("button", { name: "Thẻ" }).getAttribute("aria-pressed"),
    ).toBe("true");
    window.localStorage.removeItem("qllh-student-docs-layout");
  });

  it("bấm vào dòng mở hộp xem trước", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: /Bai_01_Chao_hoi/ }));
    expect(
      await screen.findByRole("dialog", { name: "Bai_01_Chao_hoi" }),
    ).toBeTruthy();
  });
});
