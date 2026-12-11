import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import { DocumentPreviewPanel } from "@/features/m04/library/document-preview-panel";
import type { VersionView } from "@/features/m04/library/types";

// Khung xem trước ngay trên tab Tổng quan của trang chi tiết tài liệu.

const version = (patch: Partial<VersionView>): VersionView => ({
  id: "v1",
  number: 1,
  state: "READY",
  group: "PDF",
  bytes: 1000,
  assetId: "a1",
  thumbAssetId: null,
  extension: "pdf",
  externalUrl: null,
  externalProvider: null,
  rejectionCode: null,
  changeNote: null,
  createdAt: "2026-12-10T00:00:00.000Z",
  ...patch,
});

const item = { name: "Bài 1", kind: "FILE" as const, status: "READY" as const };

function renderPanel(
  props: Partial<React.ComponentProps<typeof DocumentPreviewPanel>>,
) {
  return render(
    <NextIntlClientProvider
      locale="vi"
      messages={messages.vi}
      timeZone="Asia/Ho_Chi_Minh"
    >
      <DocumentPreviewPanel
        item={item}
        version={version({})}
        onFullscreen={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("DocumentPreviewPanel", () => {
  it("nhúng trình phát YouTube (youtube-nocookie) ngay trên trang", () => {
    const { container } = renderPanel({
      item: { ...item, kind: "LINK" },
      version: version({
        group: "LINK",
        assetId: null,
        externalUrl: "https://youtu.be/MYfINgAA4Ss?si=abc",
        externalProvider: "YOUTUBE",
      }),
    });
    const frame = container.querySelector("iframe");
    expect(frame?.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/MYfINgAA4Ss",
    );
    expect(frame?.getAttribute("sandbox")).toContain("allow-scripts");
    expect(frame?.parentElement?.className).toContain("aspect-video");
    expect(
      screen
        .getByRole("link", { name: /Xem trên YouTube/ })
        .getAttribute("href"),
    ).toBe("https://youtu.be/MYfINgAA4Ss?si=abc");
    expect(screen.getByText(/dịch vụ bên ngoài/)).toBeTruthy();
  });

  it("không nhúng liên kết lạ, chỉ hiện thẻ mở liên kết", () => {
    const { container } = renderPanel({
      item: { ...item, kind: "LINK" },
      version: version({
        group: "LINK",
        assetId: null,
        externalUrl: "https://example.com/bai-1",
        externalProvider: "OTHER",
      }),
    });
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByText("example.com")).toBeTruthy();
    expect(
      screen
        .getAllByRole("link", { name: /Mở liên kết/ })[0]
        ?.getAttribute("rel"),
    ).toBe("noopener noreferrer");
  });

  it("PDF dùng route tệp có kiểm quyền, có nút tải và toàn màn hình", () => {
    const { container } = renderPanel({});
    expect(container.querySelector("iframe")?.getAttribute("src")).toBe(
      "/api/m04/versions/v1/file",
    );
    expect(
      screen.getByRole("link", { name: /Tải xuống/ }).getAttribute("href"),
    ).toBe("/api/m04/versions/v1/file?download=1");
    expect(screen.getByRole("button", { name: /Toàn màn hình/ })).toBeTruthy();
  });

  it("video có trình phát, tệp đang xử lý thì báo chờ", () => {
    const { container } = renderPanel({
      version: version({ group: "VIDEO", extension: "mp4" }),
    });
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "/api/m04/versions/v1/file",
    );
    cleanup();
    renderPanel({
      item: { ...item, status: "PROCESSING" },
      version: null,
    });
    expect(screen.getByText("Đang xử lý tệp")).toBeTruthy();
  });
});
