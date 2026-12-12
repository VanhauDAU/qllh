import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateDraftScope,
  clearDraftBackups,
  readScopedDeviceData,
  writeScopedDeviceData,
} from "../../frontend/src/lib/autosave/draft-backup";
import { keepPlanStepChecks } from "../../frontend/src/features/teaching/teaching-logic";

const key = "teaching-steps:one";
const scope = { workspaceId: "ws", userId: "teacher" };
const week = 7 * 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.restoreAllMocks();
  clearDraftBackups();
});

describe("dấu tích giáo án theo thiết bị", () => {
  it("giữ nguyên tiêu đề ở đúng vị trí, xóa khi đổi tiêu đề, thứ tự hoặc số bước", () => {
    const checks = { 0: "A", 1: "B", 2: "C", 3: "D" };
    expect(
      keepPlanStepChecks(checks, [
        { title: "A" },
        { title: "C" },
        { title: "Mới" },
      ]),
    ).toEqual({ 0: "A" });
    expect(
      keepPlanStepChecks(
        checks,
        ["A", "B", "C", "D"].map((title) => ({ title })),
      ),
    ).toBe(checks);
  });

  it("tách theo tài khoản, workspace và buổi, tự hết hạn sau bảy ngày", () => {
    activateDraftScope(scope);
    const now = Date.now();
    writeScopedDeviceData(key, { 0: "A" }, now);
    expect(
      localStorage.getItem("qllh:draft:ws:teacher:teaching-steps:one"),
    ).toBeTruthy();
    expect(readScopedDeviceData(key, now + week)?.value).toEqual({ 0: "A" });
    expect(readScopedDeviceData("teaching-steps:two", now)).toBeNull();
    expect(readScopedDeviceData(key, now + week + 1)).toBeNull();
    writeScopedDeviceData(key, { 0: "A" });
    activateDraftScope({ ...scope, workspaceId: "other" });
    expect(readScopedDeviceData(key)).toBeNull();
    writeScopedDeviceData(key, { 0: "A" });
    activateDraftScope({ ...scope, workspaceId: "other", userId: "other" });
    expect(readScopedDeviceData(key)).toBeNull();
  });

  it("giữ dấu trong phiên nếu localStorage bị chặn và xóa khi đăng xuất", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    activateDraftScope(scope);
    writeScopedDeviceData(key, { 1: "B" });
    expect(readScopedDeviceData(key)?.value).toEqual({ 1: "B" });
    clearDraftBackups();
    expect(readScopedDeviceData(key)).toBeNull();
  });
});
