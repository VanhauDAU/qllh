import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/giaovien/lop-hoc/x",
  useSearchParams: () => new URLSearchParams(),
}));

const folder = (id: string, name: string, parentId: string | null) => ({
  id,
  parentId,
  isRoot: id === "root",
  name,
  color: id === "f1" ? "blue" : null,
  favorite: false,
  depth: parentId ? 1 : 0,
  documentCount: 1,
  version: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
});
const version = (id: string, group: string) => ({
  id,
  number: 1,
  state: "READY",
  group,
  bytes: 1024,
  assetId: null,
  thumbAssetId: null,
  extension: null,
  externalUrl: null,
});
const doc = (id: string, name: string, folderId: string, group: string) => ({
  id,
  code: id,
  name,
  kind: "FILE",
  folderId,
  description: null,
  tags: [],
  favorite: false,
  status: "READY",
  current: version(`v-${id}`, group),
  latest: null,
  sharedClassCount: 0,
  version: 0,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-05T00:00:00.000Z",
});
const docs = [
  doc("d1", "Đề cương", "root", "PDF"),
  doc("d2", "Bài nghe", "root", "AUDIO"),
  doc("d3", "Từ vựng tuần 1", "f1", "WORD"),
];
const urls: string[] = [];

vi.mock("@/lib/api-query", () => ({
  useApiQuery: (url: string | null) => {
    if (url) urls.push(url);
    if (url === "/api/m04/folders")
      return {
        data: {
          rootId: "root",
          folders: [folder("root", "", null), folder("f1", "HSK1", "root")],
        },
        isFetching: false,
      };
    if (!url) return { data: undefined, isFetching: false };
    const params = new URL(url, "http://x").searchParams;
    const folderId = params.get("folderId");
    return {
      data: {
        items: docs.filter((row) => !folderId || row.folderId === folderId),
      },
      isFetching: false,
    };
  },
}));

const { DocumentPicker } =
  await import("../../frontend/src/features/m04/library/document-picker");

function show(onPick = vi.fn()) {
  render(
    <NextIntlClientProvider
      locale="vi"
      messages={messages.vi}
      timeZone="Asia/Ho_Chi_Minh"
    >
      <DocumentPicker open onOpenChange={vi.fn()} multiple onPick={onPick} />
    </NextIntlClientProvider>,
  );
  return onPick;
}

describe("Hộp chọn từ kho tài liệu", () => {
  afterEach(() => {
    cleanup();
    urls.length = 0;
  });

  it("duyệt thư mục: thư mục con, đường dẫn và tài liệu của thư mục", () => {
    show();
    expect(screen.getByRole("button", { name: /HSK1/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Đề cương/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Từ vựng tuần 1/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /HSK1/ }));
    expect(screen.getByRole("button", { name: /Từ vựng tuần 1/ })).toBeTruthy();
    expect(
      screen.getByRole("navigation", { name: "Vị trí trong kho" }).textContent,
    ).toContain("HSK1");
    fireEvent.click(screen.getByRole("button", { name: "Kho của tôi" }));
    expect(screen.getByRole("button", { name: /Đề cương/ })).toBeTruthy();
  });

  it("tìm kiếm xét cả kho", () => {
    show();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "tuần" },
    });
    expect(urls.at(-1)).toContain("all=true");
    expect(screen.getByText("Kết quả trong toàn bộ kho")).toBeTruthy();
  });

  it("chọn tất cả, đếm số đã chọn và trả về phiên bản", () => {
    const onPick = show();
    expect(screen.getByText("Chưa chọn tài liệu nào")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Chọn tất cả"));
    expect(screen.getByText("Đã chọn 2 tài liệu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Chọn 2 tài liệu" }));
    expect(
      onPick.mock.calls[0]![0].map(
        (row: { versionId: string }) => row.versionId,
      ),
    ).toEqual(["v-d1", "v-d2"]);
  });
});
