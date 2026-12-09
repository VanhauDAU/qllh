import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MascotStage } from "../../../frontend/src/features/mascot/components/MascotStage";
import { MascotNotice } from "../../../frontend/src/features/mascot/components/MascotNotice";
import { mascotStateForStatus } from "../../../frontend/src/features/mascot/presets";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const anim = (container: HTMLElement) =>
  container.querySelector(".pinky")!.getAttribute("data-anim");

describe("mascotStateForStatus", () => {
  it("maps lifecycle statuses and falls back to idle", () => {
    expect(mascotStateForStatus("DRAFT")).toBe("thinking");
    expect(mascotStateForStatus("ACTIVE")).toBe("idle");
    expect(mascotStateForStatus("COMPLETED")).toBe("celebrate");
    expect(mascotStateForStatus("UNKNOWN")).toBe("idle");
    expect(mascotStateForStatus(null)).toBe("idle");
  });
});

describe("MascotStage", () => {
  it("waves once on mount, then settles to its base state", () => {
    const { container } = render(<MascotStage state="thinking" />);
    expect(anim(container)).toBe("welcome");
    act(() => vi.advanceTimersByTime(1500));
    expect(anim(container)).toBe("thinking");
  });
  it("cheers when cheerKey changes, not on first render", () => {
    const { container, rerender } = render(
      <MascotStage greet={false} cheerKey="DRAFT" />,
    );
    expect(anim(container)).toBe("idle");
    rerender(<MascotStage greet={false} cheerKey="ACTIVE" />);
    expect(anim(container)).toBe("success");
    act(() => vi.advanceTimersByTime(1000));
    expect(anim(container)).toBe("idle");
  });
});

describe("MascotNotice", () => {
  it("announces errors and renders caller actions", () => {
    render(
      <MascotNotice
        variant="error"
        title="Lỗi tải"
        action={<button type="button">Thử lại</button>}
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Lỗi tải");
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeTruthy();
  });
  it("uses the thinking pose for coming-soon features", () => {
    const { container } = render(
      <MascotNotice variant="coming" title="Sắp ra mắt" />,
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(anim(container)).toBe("thinking");
  });
});
