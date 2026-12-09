import React from "react";
import {
  act,
  cleanup,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "@qllh/i18n";
import { Mascot } from "../../../frontend/src/features/mascot/components/Mascot";
import { MascotLoader } from "../../../frontend/src/features/mascot/components/MascotLoader";
import { MascotFeedback } from "../../../frontend/src/features/mascot/components/MascotFeedback";
import {
  MascotReminder,
  reminderWindow,
} from "../../../frontend/src/features/mascot/components/MascotReminder";
import { useDelayedLoading } from "../../../frontend/src/features/mascot/hooks/useDelayedLoading";

const withIntl = (ui: React.ReactElement) => (
  <NextIntlClientProvider locale="vi" messages={messages.vi}>
    {ui}
  </NextIntlClientProvider>
);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Mascot", () => {
  it("renders the 21 Figma parts, decorative by default", () => {
    const { container } = render(<Mascot />);
    const root = container.querySelector(".pinky")!;
    expect(root.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("[data-part]")).toHaveLength(21);
    expect(container.querySelector("svg")!.getAttribute("viewBox")).toBe(
      "0 0 512 512",
    );
  });
  it("exposes an accessible name when not decorative", () => {
    render(<Mascot decorative={false} label="Pinky" />);
    expect(screen.getByRole("img", { name: "Pinky" })).toBeTruthy();
  });
  it("namespaces gradient ids per instance", () => {
    const { container } = render(
      <>
        <Mascot />
        <Mascot />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((n) => n.id);
    expect(ids.length).toBeGreaterThan(20);
    expect(new Set(ids).size).toBe(ids.length);
    const fills = [...container.querySelectorAll("[fill^='url(#']")].map((n) =>
      n.getAttribute("fill")!.slice(5, -1),
    );
    for (const ref of fills) expect(ids).toContain(ref);
  });
  it("plays a one-shot once, then settles to idle and reports the end", () => {
    const end = vi.fn();
    const { container } = render(
      <Mascot state="success" onAnimationEnd={end} />,
    );
    const root = container.querySelector(".pinky")!;
    expect(root.getAttribute("data-anim")).toBe("success");
    act(() => vi.advanceTimersByTime(999));
    expect(end).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(end).toHaveBeenCalledTimes(1);
    expect(root.getAttribute("data-anim")).toBe("idle");
  });
  it("replays when playKey changes", () => {
    const end = vi.fn();
    const { container, rerender } = render(
      <Mascot state="error" playKey={1} onAnimationEnd={end} />,
    );
    act(() => vi.advanceTimersByTime(700));
    rerender(<Mascot state="error" playKey={2} onAnimationEnd={end} />);
    expect(container.querySelector(".pinky")!.getAttribute("data-anim")).toBe(
      "error",
    );
    act(() => vi.advanceTimersByTime(700));
    expect(end).toHaveBeenCalledTimes(2);
  });
  it("ends immediately without motion (no reliance on animationend)", () => {
    const end = vi.fn();
    const { container } = render(
      <Mascot state="celebrate" motion="none" onAnimationEnd={end} />,
    );
    expect(container.querySelector(".pinky")!.getAttribute("data-motion")).toBe(
      "none",
    );
    act(() => vi.advanceTimersByTime(0));
    expect(end).toHaveBeenCalledTimes(1);
  });
  it("keeps loops running while pending and falls back for P1 states", () => {
    const { container, rerender } = render(<Mascot state="loading" />);
    act(() => vi.advanceTimersByTime(5000));
    expect(container.querySelector(".pinky")!.getAttribute("data-anim")).toBe(
      "loading",
    );
    rerender(<Mascot state="reading" />);
    expect(container.querySelector(".pinky")!.getAttribute("data-anim")).toBe(
      "idle",
    );
  });
  it("leaves no timers behind after unmount", () => {
    const { unmount } = render(<Mascot state="welcome" interactive />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("loading", () => {
  it("never shows for requests faster than the delay", () => {
    const { result, rerender } = renderHook(({ on }) => useDelayedLoading(on), {
      initialProps: { on: true },
    });
    act(() => vi.advanceTimersByTime(150));
    rerender({ on: false });
    expect(result.current).toBe("idle");
    act(() => vi.advanceTimersByTime(1000));
    expect(result.current).toBe("idle");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("shows after 200ms and escalates after 10s", () => {
    const { result } = renderHook(() => useDelayedLoading(true));
    expect(result.current).toBe("pending");
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe("shown");
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current).toBe("long");
  });
  it("MascotLoader announces politely and offers cancel only when long", () => {
    const cancel = vi.fn();
    const { rerender } = render(
      withIntl(
        <MascotLoader
          active
          messageKey="mascot.loading.schedule"
          onCancel={cancel}
        />,
      ),
    );
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-busy")).toBe("true");
    expect(status.textContent).toBe("");
    act(() => vi.advanceTimersByTime(200));
    expect(screen.getByText("Đang sắp xếp lịch học…")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    act(() => vi.advanceTimersByTime(10_000));
    act(() => screen.getByRole("button", { name: "Hủy" }).click());
    expect(cancel).toHaveBeenCalled();
    rerender(
      withIntl(
        <MascotLoader active={false} messageKey="mascot.loading.schedule" />,
      ),
    );
    expect(screen.getByRole("status").textContent).toBe("");
  });
});

describe("feedback and reminder", () => {
  it("error feedback uses role=alert with retry", () => {
    const retry = vi.fn();
    render(
      withIntl(
        <MascotFeedback
          status="error"
          messageKey="mascot.error.network"
          onRetry={retry}
        />,
      ),
    );
    expect(screen.getByRole("alert").textContent).toContain(
      "Không thể kết nối",
    );
    act(() => screen.getByRole("button", { name: "Thử lại" }).click());
    expect(retry).toHaveBeenCalled();
  });
  it("reminds only within 15 minutes before the real start time", () => {
    const start = new Date("2026-12-09T10:00:00Z");
    expect(reminderWindow(start)).toEqual({
      from: start.getTime() - 15 * 60_000,
      to: start.getTime(),
    });
    let now = start.getTime() - 20 * 60_000;
    const clock = () => now;
    vi.setSystemTime(now);
    render(
      withIntl(<MascotReminder sessionId="s1" startsAt={start} now={clock} />),
    );
    expect(screen.queryByText("Sắp đến giờ học rồi!")).toBeNull();
    now += 5 * 60_000;
    act(() => vi.advanceTimersByTime(5 * 60_000 + 50));
    expect(screen.getByText("Sắp đến giờ học rồi!")).toBeTruthy();
  });
  it("does not remind for cancelled sessions", () => {
    const start = new Date(Date.now() + 5 * 60_000);
    render(
      withIntl(<MascotReminder sessionId="s2" startsAt={start} cancelled />),
    );
    expect(screen.queryByText("Sắp đến giờ học rồi!")).toBeNull();
  });
});
